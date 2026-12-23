"use strict";

const fs = require("node:fs");
const crypto = require("node:crypto");

const INTEGRITY_BLOCK_SIZE = 4 * 1024 * 1024;
const COPY_CHUNK_SIZE = 1024 * 1024;

function computeIntegrity(buf) {
  const hash = crypto.createHash("sha256").update(buf).digest("hex");
  const blocks = [];
  if (buf.length === 0) {
    blocks.push(hash);
  } else {
    for (let off = 0; off < buf.length; off += INTEGRITY_BLOCK_SIZE) {
      const end = Math.min(off + INTEGRITY_BLOCK_SIZE, buf.length);
      blocks.push(crypto.createHash("sha256").update(buf.subarray(off, end)).digest("hex"));
    }
  }
  return { algorithm: "SHA256", hash, blockSize: INTEGRITY_BLOCK_SIZE, blocks };
}

function encodeHeader(headerObj) {
  const jsonBuf = Buffer.from(JSON.stringify(headerObj), "utf8");
  const padLen = (4 - (jsonBuf.length % 4)) % 4;
  const stringFieldSize = 4 + jsonBuf.length + padLen;
  const headerPickleSize = 4 + stringFieldSize;
  const out = Buffer.alloc(8 + headerPickleSize);
  out.writeUInt32LE(4, 0);
  out.writeUInt32LE(headerPickleSize, 4);
  out.writeUInt32LE(stringFieldSize, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  jsonBuf.copy(out, 16);
  return out;
}

function readAsarHeader(asarPath) {
  const fd = fs.openSync(asarPath, "r");
  try {
    const prefix = Buffer.alloc(16);
    if (fs.readSync(fd, prefix, 0, 16, 0) !== 16) throw new Error("Invalid ASAR: truncated header");
    const sizePickleLen = prefix.readUInt32LE(0);
    const headerPickleSize = prefix.readUInt32LE(4);
    const jsonLen = prefix.readUInt32LE(12);
    if (sizePickleLen !== 4 || jsonLen > headerPickleSize) throw new Error("Invalid ASAR: malformed pickle header");
    const jsonBuf = Buffer.alloc(jsonLen);
    if (fs.readSync(fd, jsonBuf, 0, jsonLen, 16) !== jsonLen) throw new Error("Invalid ASAR: truncated JSON");
    const header = JSON.parse(jsonBuf.toString("utf8"));
    return { header, baseOffset: 8 + headerPickleSize };
  } finally {
    fs.closeSync(fd);
  }
}

function findEntry(header, relPath) {
  const parts = relPath.replace(/\\/g, "/").split("/").filter(Boolean);
  let node = header;
  for (const p of parts) {
    if (!node || !node.files || !Object.prototype.hasOwnProperty.call(node.files, p)) return null;
    node = node.files[p];
  }
  return node;
}

function readFileFromAsar(asarPath, relPath) {
  const { header, baseOffset } = readAsarHeader(asarPath);
  const entry = findEntry(header, relPath);
  if (!entry || entry.files) throw new Error(`Entry not found in ASAR: ${relPath}`);
  if (entry.unpacked) throw new Error(`Entry is unpacked outside ASAR: ${relPath}`);
  const fd = fs.openSync(asarPath, "r");
  try {
    const buf = Buffer.alloc(entry.size);
    const bytes = fs.readSync(fd, buf, 0, entry.size, baseOffset + Number(entry.offset));
    if (bytes !== entry.size) throw new Error(`Truncated ASAR read for ${relPath}`);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

function patchFilesInAsar(asarPath, outPath, replacementsMap) {
  const entries = new Map();
  for (const [rawPath, buf] of Object.entries(replacementsMap || {})) {
    const norm = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
    entries.set(norm, Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), "utf8"));
  }
  const { header: origHeader, baseOffset: origBase } = readAsarHeader(asarPath);
  const nextHeader = JSON.parse(JSON.stringify(origHeader));
  const plan = [];
  let cursor = 0;
  const matched = new Set();

  function walk(node, prefix) {
    if (!node.files) return;
    for (const name of Object.keys(node.files)) {
      const child = node.files[name];
      const curPath = prefix ? `${prefix}/${name}` : name;
      if (child.files) {
        walk(child, curPath);
        continue;
      }
      if (child.unpacked || child.link) continue;
      if (entries.has(curPath)) {
        const nextBuf = entries.get(curPath);
        matched.add(curPath);
        child.size = nextBuf.length;
        child.offset = String(cursor);
        child.integrity = computeIntegrity(nextBuf);
        plan.push({ kind: "buffer", buf: nextBuf });
        cursor += nextBuf.length;
      } else {
        const origOffset = Number(child.offset);
        const size = child.size;
        child.offset = String(cursor);
        plan.push({ kind: "copy", origOffset, size });
        cursor += size;
      }
    }
  }

  walk(nextHeader, "");
  for (const key of entries.keys()) {
    if (!matched.has(key)) throw new Error(`Target file not found in ASAR: ${key}`);
  }

  const headerBuf = encodeHeader(nextHeader);
  const inFd = fs.openSync(asarPath, "r");
  const outFd = fs.openSync(outPath, "w");
  const copyBuf = Buffer.allocUnsafe(COPY_CHUNK_SIZE);
  try {
    fs.writeSync(outFd, headerBuf, 0, headerBuf.length);
    for (const item of plan) {
      if (item.kind === "buffer") {
        if (item.buf.length > 0) fs.writeSync(outFd, item.buf, 0, item.buf.length);
      } else {
        let remaining = item.size;
        let readPos = origBase + item.origOffset;
        while (remaining > 0) {
          const toRead = Math.min(remaining, COPY_CHUNK_SIZE);
          const got = fs.readSync(inFd, copyBuf, 0, toRead, readPos);
          if (got !== toRead) throw new Error("Unexpected EOF while copying ASAR payload");
          fs.writeSync(outFd, copyBuf, 0, got);
          readPos += got;
          remaining -= got;
        }
      }
    }
  } finally {
    fs.closeSync(inFd);
    fs.closeSync(outFd);
  }
}

function patchSingleFileInAsar(asarPath, outPath, relPath, nextBuf) {
  return patchFilesInAsar(asarPath, outPath, { [relPath]: nextBuf });
}

function createAsarFromFiles(outPath, filesMap) {
  const header = { files: {} };
  const payloads = [];
  let cursor = 0;

  for (const [rawPath, content] of Object.entries(filesMap)) {
    const parts = rawPath.replace(/\\/g, "/").split("/").filter(Boolean);
    let dir = header.files;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!dir[parts[i]]) dir[parts[i]] = { files: {} };
      dir = dir[parts[i]].files;
    }
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), "utf8");
    dir[parts[parts.length - 1]] = {
      size: buf.length,
      offset: String(cursor),
      integrity: computeIntegrity(buf)
    };
    payloads.push(buf);
    cursor += buf.length;
  }

  const headerBuf = encodeHeader(header);
  const outFd = fs.openSync(outPath, "w");
  try {
    fs.writeSync(outFd, headerBuf, 0, headerBuf.length);
    for (const buf of payloads) {
      if (buf.length > 0) fs.writeSync(outFd, buf, 0, buf.length);
    }
  } finally {
    fs.closeSync(outFd);
  }
}

module.exports = {
  INTEGRITY_BLOCK_SIZE,
  computeIntegrity,
  encodeHeader,
  readAsarHeader,
  findEntry,
  readFileFromAsar,
  patchFilesInAsar,
  patchSingleFileInAsar,
  createAsarFromFiles
};
