"use strict";

const fs = require("node:fs");
const crypto = require("node:crypto");

const INTEGRITY_BLOCK_SIZE = 4 * 1024 * 1024;
const COPY_CHUNK_SIZE = 1024 * 1024;

function writeAll(fd, buf, offset, length) {
  while (length > 0) {
    const written = fs.writeSync(fd, buf, offset, length);
    if (!written) throw new Error("ASAR write made no progress");
    offset += written;
    length -= written;
  }
}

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
  let outFd;
  try {
    outFd = fs.openSync(outPath, "w");
    const copyBuf = Buffer.allocUnsafe(COPY_CHUNK_SIZE);
    writeAll(outFd, headerBuf, 0, headerBuf.length);
    for (const item of plan) {
      if (item.kind === "buffer") {
        if (item.buf.length > 0) writeAll(outFd, item.buf, 0, item.buf.length);
      } else {
        let remaining = item.size;
        let readPos = origBase + item.origOffset;
        while (remaining > 0) {
          const toRead = Math.min(remaining, COPY_CHUNK_SIZE);
          const got = fs.readSync(inFd, copyBuf, 0, toRead, readPos);
          if (got !== toRead) throw new Error("Unexpected EOF while copying ASAR payload");
          writeAll(outFd, copyBuf, 0, got);
          readPos += got;
          remaining -= got;
        }
      }
    }
  } finally {
    fs.closeSync(inFd);
    if (outFd !== undefined) fs.closeSync(outFd);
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
    writeAll(outFd, headerBuf, 0, headerBuf.length);
    for (const buf of payloads) {
      if (buf.length > 0) writeAll(outFd, buf, 0, buf.length);
    }
  } finally {
    fs.closeSync(outFd);
  }
}

function verifyAsarIntegrity(asarPath) {
  const stat = fs.statSync(asarPath);
  const { header, baseOffset } = readAsarHeader(asarPath);
  if (!header || typeof header !== "object" || !header.files || typeof header.files !== "object") {
    throw new Error("Invalid ASAR: missing files root");
  }
  if (baseOffset > stat.size) throw new Error("Invalid ASAR: header exceeds file size");
  const fd = fs.openSync(asarPath, "r");
  try {
    function walk(node, prefix) {
      if (!node || typeof node !== "object" || !node.files) return;
      for (const name of Object.keys(node.files)) {
        const child = node.files[name];
        const curPath = prefix ? `${prefix}/${name}` : name;
        if (!child || typeof child !== "object") throw new Error(`Invalid ASAR entry: ${curPath}`);
        if (child.files) { walk(child, curPath); continue; }
        if (child.unpacked || child.link) continue;
        const size = Number(child.size);
        const offset = Number(child.offset);
        if (!Number.isInteger(size) || size < 0 || !Number.isInteger(offset) || offset < 0) {
          throw new Error(`Invalid ASAR offset/size: ${curPath}`);
        }
        if (baseOffset + offset + size > stat.size) throw new Error(`Truncated ASAR payload: ${curPath}`);
        if (child.integrity) {
          const integ = child.integrity;
          if (integ.algorithm && integ.algorithm !== "SHA256") {
            throw new Error(`Unsupported ASAR integrity algorithm for ${curPath}: ${integ.algorithm}`);
          }
          const blockSize = integ.blockSize === undefined ? INTEGRITY_BLOCK_SIZE : integ.blockSize;
          if (!Number.isSafeInteger(blockSize) || blockSize <= 0) {
            throw new Error(`Invalid ASAR integrity blockSize: ${curPath}`);
          }
          const fullHash = crypto.createHash("sha256");
          const actualBlocks = [];
          if (size === 0) {
            actualBlocks.push(crypto.createHash("sha256").digest("hex"));
          } else {
            let remaining = size;
            let pos = baseOffset + offset;
            while (remaining > 0) {
              const bLen = Math.min(remaining, blockSize);
              const blockHash = crypto.createHash("sha256");
              let bRem = bLen;
              while (bRem > 0) {
                const chunk = Buffer.allocUnsafe(Math.min(bRem, COPY_CHUNK_SIZE));
                const got = fs.readSync(fd, chunk, 0, chunk.length, pos);
                if (got !== chunk.length) throw new Error(`Truncated ASAR read: ${curPath}`);
                fullHash.update(chunk);
                blockHash.update(chunk);
                pos += got;
                bRem -= got;
              }
              actualBlocks.push(blockHash.digest("hex"));
              remaining -= bLen;
            }
          }
          const gotHash = fullHash.digest("hex");
          if (integ.hash && gotHash !== integ.hash) throw new Error(`ASAR integrity hash mismatch: ${curPath}`);
          if (Array.isArray(integ.blocks) && (integ.blocks.length !== actualBlocks.length || integ.blocks.some((b, i) => b !== actualBlocks[i]))) {
            throw new Error(`ASAR integrity block mismatch: ${curPath}`);
          }
        }
      }
    }
    walk(header, "");
  } finally {
    fs.closeSync(fd);
  }
  return { valid: true, header, baseOffset, size: stat.size };
}

module.exports = {
  INTEGRITY_BLOCK_SIZE,
  computeIntegrity,
  encodeHeader,
  readAsarHeader,
  findEntry,
  readFileFromAsar,
  verifyAsarIntegrity,
  patchFilesInAsar,
  patchSingleFileInAsar,
  createAsarFromFiles
};
