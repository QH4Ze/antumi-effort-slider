(function (root) {
  "use strict";

  const VERSION = "1.0.0";
  const STYLE_ID = "antumi-question-popup-styles";
  const ROOT_ID = "antumi-question-popup-root";
  const STORAGE_KEY = "antumi.questionPopup.dismissed.v1";
  const SETTLE_MS = 750;
  const MIN_OPTIONS = 2;
  const MAX_OPTIONS = 8;

  const QUESTION_HINT_RE =
    /[?？]|(?:请选择|请选|选哪|哪一项|哪一个|哪一种|哪种|更倾向|更偏好|更喜欢|想选|偏向哪|想要哪|回复(?:数字|编号|选项|字母|[1-9A-Za-z])|告诉(?:我|一下).{0,10}(?:哪|选|倾向|方案)|你(?:倾向|想选|希望选|决定选|会选))|\b(?:which\s+(?:one|option|approach|way|style|plan)|choose\s+(?:one|an\s+option|between|from)|select\s+(?:one|an\s+option)|pick\s+(?:one|your)|do\s+you\s+prefer|would\s+you\s+(?:prefer|like|choose)|reply\s+with|let\s+me\s+know\s+which)\b/i;

  const NON_QUESTION_LEAD_RE =
    /(?:步骤|原因|改动|修改|变更|总结|清单|示例|结果|说明|注意事项|优点|缺点|包括|例如|已完成|steps|summary|changes|examples|results)(?:如下|包括)?[：:]?$/i;

  const OPTIONS_HEADING_RE = /^(?:可选项|选项|可选方案|方案|可选|options|choices)(?:如下)?[：:]?$/i;
  const REPLY_HINT_RE = /回复\s*(?:数字|编号|选项|字母|[1-9A-H])|\breply with\b/i;
  const BACK_REFERENCE_RE = /(?:哪一?[个项种条款边]|哪)(?:方案|选项|方式|版本|路线)?(?:呢|好)?[？?。！!]?$|(?:上述|以上|前者|后者|二选一|请选)|\b(?:which (?:one|option|approach|plan)|which do you prefer|choose one|pick one|select one)\b/i;

  const COMMAND_ONLY_RE = /^(?:https?:\/\/|\$\s|npm\s|pnpm\s|yarn\s|npx\s|git\s|node\s|cd\s|curl\s|pip\s|python\s)/i;

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function stripCodeFences(raw) {
    return String(raw || "")
      .replace(/\r\n?/g, "\n")
      .replace(/```[\s\S]*?```/g, "\n")
      .replace(/~~~[\s\S]*?~~~/g, "\n");
  }

  function cleanInlineMarkdown(raw) {
    return String(raw || "")
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/~~([^~]+)~~/g, "$1")
      .replace(/^#+\s+/, "")
      .replace(/^>\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitOptionTitleAndDesc(text) {
    const cleaned = cleanInlineMarkdown(text);
    const m = cleaned.match(/^([^：:]{2,42})\s*[：:]\s*(.+)$/) || cleaned.match(/^([^—–]{2,42}?)\s+[-—–]\s+(.+)$/);
    if (m && m[1].trim().length >= 2 && m[2].trim().length >= 4 && cleaned.length > 26) {
      return { title: m[1].trim(), desc: m[2].trim(), full: cleaned };
    }
    return { title: cleaned, desc: "", full: cleaned };
  }

  function matchOptionLine(rawLine) {
    const line = String(rawLine || "").trim();
    if (!line) return null;
    const unwrapped = line
      .replace(/^[-*•]\s+/, "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/^\*\*([^*]{1,80})\*\*/, "$1")
      .replace(/^__([^_]{1,80})__/, "$1")
      .trim();

    let m = unwrapped.match(/^(?:[（(](\d{1,2})[）)]|(\d{1,2})\s*[.、)）:：])\s*(.+)$/);
    if (m) {
      const num = Number(m[1] || m[2]);
      const body = m[3].trim();
      if (num >= 1 && num <= 12 && body) return { kind: "num", order: num, key: String(num), rawBody: body };
    }

    m = unwrapped.match(/^(?:(?:方案|选项|Option)\s*)?(?:[（(]([A-Ha-h])[）)]|([A-Ha-h])\s*[.、)）:：])\s*(.+)$/i);
    if (m) {
      const ch = (m[1] || m[2]).toUpperCase();
      const body = m[3].trim();
      const code = ch.charCodeAt(0) - 64;
      if (code >= 1 && code <= 8 && body) return { kind: "alpha", order: code, key: ch, rawBody: body };
    }

    m = unwrapped.match(/^(?:方案|选项|Option)\s*(\d{1,2})\s*[.、:：\-—–]\s*(.+)$/i);
    if (m) {
      const num = Number(m[1]);
      const body = m[2].trim();
      if (num >= 1 && num <= 12 && body) return { kind: "num", order: num, key: String(num), rawBody: body };
    }

    m = line.match(/^[-*•]\s+(.+)$/);
    if (m && m[1].trim()) return { kind: "bullet", order: 0, key: "", rawBody: m[1].trim() };
    return null;
  }

  function hasQuestionSignal(text) {
    return QUESTION_HINT_RE.test(String(text || ""));
  }

  function findLastPrompt(lines) {
    let replyHint = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (matchOptionLine(lines[i])) continue;
      const text = cleanInlineMarkdown(lines[i]);
      if (!hasQuestionSignal(text)) continue;
      // “回复编号即可”是填写说明，不能抢走前面的题干。
      if (REPLY_HINT_RE.test(text) && !/[?？]/.test(text)) {
        if (replyHint < 0) replyHint = i;
        continue;
      }
      return i;
    }
    return replyHint;
  }

  function matchesPrompt(question, items, trailing) {
    const keys = question.match(/\b([A-H1-9])\s*(?:还是|或是?|\/|or)\s*([A-H1-9])\b/i);
    if (keys) return keys.slice(1).every(k => items.some(item => item.key === k.toUpperCase()));
    // 题干直接写出“浅色还是深色”时，不把旁边另一组列表当作这两个答案。
    if (/还是|\bor\b/i.test(question)) {
      const named = items.filter(item => {
        const title = cleanInlineMarkdown(item.bodyLines[0]).split(/[：:（(—]/)[0].trim();
        return title && question.toLowerCase().includes(title.toLowerCase());
      });
      return named.length >= 2;
    }
    if (trailing) return BACK_REFERENCE_RE.test(question) || REPLY_HINT_RE.test(question);
    if (/吗[?？]$|是否|要不要|能不能/.test(question) && !/选|哪/.test(question)) {
      return items.some(item => /^(?:不|否|暂|取消|稍后|以后|跳过|先不|拒绝)/.test(cleanInlineMarkdown(item.bodyLines[0])));
    }
    return !/^(?:为什么|为何|怎么回事|why\b)/i.test(question);
  }

  function parseQuestionBlock(rawText) {
    const lines = stripCodeFences(rawText).split("\n").filter(line => line.trim());
    const prompt = findLastPrompt(lines);
    if (prompt < 0) return null;
    const question = cleanInlineMarkdown(lines[prompt]).replace(/[：:]\s*$/, "");
    if (!question || question.length > 320) return null;

    // 先定位最后一问，再找紧邻的列表。即使新题只有一个选项，也不能回退到旧题。
    let following = prompt + 1;
    if (OPTIONS_HEADING_RE.test(cleanInlineMarkdown(lines[following]))) following++;
    const hasFollowingList = !!matchOptionLine(lines[following]);
    let i = hasFollowingList ? following : 0;

    while (i <= following && i < lines.length) {
      const first = matchOptionLine(lines[i]);
      if (!first || (first.kind !== "bullet" && first.order !== 1)) { i++; continue; }

      const startIdx = i;
      const items = [];
      let expected = first.kind === "bullet" ? 0 : 1;
      let j = i;

      while (j < lines.length) {
        const raw = lines[j];
        const trimmed = raw.trim();
        const matched = matchOptionLine(raw);
        if (matched && matched.kind === first.kind && (first.kind === "bullet" || matched.order === expected)) {
          items.push({ kind: matched.kind, key: matched.kind === "bullet" ? String(items.length + 1) : matched.key, bodyLines: [matched.rawBody] });
          if (first.kind !== "bullet") expected++;
          j++;
          continue;
        }
        if (j !== prompt && items.length > 0 && (/^\s{2,}/.test(raw) || /^\t/.test(raw)) && !matched) {
          items[items.length - 1].bodyLines.push(trimmed);
          j++;
          continue;
        }
        break;
      }

      const trailing = j === prompt && !hasFollowingList && following === prompt + 1;
      if ((startIdx === following || trailing) && items.length >= MIN_OPTIONS && items.length <= MAX_OPTIONS) {
        if (trailing && NON_QUESTION_LEAD_RE.test(cleanInlineMarkdown(lines[startIdx - 1]))) return null;
        if (!matchesPrompt(question, items, trailing)) return null;

        const options = items.map((it, idx) => {
          const split = splitOptionTitleAndDesc(it.bodyLines.map(cleanInlineMarkdown).filter(Boolean).join(" — "));
          return {
            index: idx,
            key: it.key || String(idx + 1),
            badge: String(idx + 1),
            title: split.title,
            desc: split.desc,
            full: split.full,
            sendText: it.kind === "alpha" ? `${it.key}. ${split.full}` : `${idx + 1}. ${split.full}`
          };
        });

        const validLengths = options.every((o) => o.full.length >= 1 && o.full.length <= 240);
        const allCommands = options.every((o) => COMMAND_ONLY_RE.test(o.full));
        const bulletOk = first.kind !== "bullet" || (options.length <= 6 && options.every((o) => o.full.length <= 96));
        const allQuestions = options.every(o => /[?？]$/.test(o.full));
        if (validLengths && !allCommands && !allQuestions && bulletOk) {
          return { question, options, kind: first.kind, signature: hashString(JSON.stringify([question, options.map(o => o.sendText)])) };
        }
      }
      i = Math.max(j, i + 1);
    }

    return null;
  }

  function composeReplyText(selectedOption, customText) {
    const custom = String(customText || "").trim();
    if (selectedOption && custom) return `${selectedOption.sendText}\n${custom}`;
    if (selectedOption) return selectedOption.sendText;
    return custom;
  }

  function extractTextFromMessageElement(el) {
    if (!el) return "";
    const SKIP_TAGS = new Set(["PRE", "STYLE", "SCRIPT", "BUTTON", "SVG", "NOSCRIPT", "TEXTAREA", "INPUT"]);
    const BLOCK_TAGS = new Set(["P", "DIV", "SECTION", "ARTICLE", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"]);
    const out = [];

    const isSkippedEl = (node) =>
      SKIP_TAGS.has(node.tagName) ||
      !!(node.classList && (node.classList.contains("chat-code") || node.classList.contains("chat-notice") || node.classList.contains("chat-reasoning-body")));

    function readInline(node) {
      if (!node) return "";
      if (node.nodeType === 3) return node.nodeValue || "";
      if (node.nodeType !== 1 || isSkippedEl(node) || node.tagName === "OL" || node.tagName === "UL") return "";
      if (node.tagName === "BR") return "\n";
      let s = "";
      for (let c = node.firstChild; c; c = c.nextSibling) s += readInline(c);
      return s;
    }

    function walk(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        const t = (node.nodeValue || "").trim();
        if (t) out.push(t);
        return;
      }
      if (node.nodeType !== 1 || isSkippedEl(node)) return;
      const tag = node.tagName;

      if (tag === "OL" || tag === "UL") {
        const start = tag === "OL" ? Math.max(1, parseInt(node.getAttribute("start") || "1", 10) || 1) : 1;
        let idx = 0;
        for (let c = node.firstChild; c; c = c.nextSibling) {
          if (c.nodeType !== 1 || c.tagName !== "LI") continue;
          const liText = readInline(c).replace(/\s+/g, " ").trim();
          if (liText) {
            if (tag === "OL") {
              out.push(/^(?:[（(]?\d{1,2}[）).、:：]|[（(]?[A-Ha-h][）).、:：])/.test(liText) ? liText : `${start + idx}. ${liText}`);
            } else {
              out.push(/^(?:[（(]?\d{1,2}[）).、:：]|[（(]?[A-Ha-h][）).、:：]|[-*•]\s)/.test(liText) ? liText : `- ${liText}`);
            }
          }
          idx++;
        }
        return;
      }

      if (BLOCK_TAGS.has(tag)) {
        let hasNestedBlock = false;
        for (let c = node.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 1 && (BLOCK_TAGS.has(c.tagName) || c.tagName === "OL" || c.tagName === "UL" || c.tagName === "PRE")) {
            hasNestedBlock = true;
            break;
          }
        }
        if (hasNestedBlock) {
          for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
        } else {
          for (const line of readInline(node).split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean)) out.push(line);
        }
        return;
      }

      for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
    }

    const md = el.querySelector ? el.querySelector(".chat-markdown, .markdown-content") : null;
    walk(md || el);
    return out.join("\n");
  }

  function normalizeManualPayload(payload) {
    if (!payload) return null;
    if (typeof payload === "string") return parseQuestionBlock(payload);
    if (!payload.question || !Array.isArray(payload.options)) return null;
    return {
      question: String(payload.question),
      options: payload.options.map((o, idx) => {
        const raw = typeof o === "string" ? o : (o.full || o.title || "");
        const split = splitOptionTitleAndDesc(raw);
        return {
          index: idx,
          key: String(idx + 1),
          badge: String(idx + 1),
          title: (typeof o === "object" && o.title) || split.title,
          desc: (typeof o === "object" && o.desc) || split.desc,
          full: split.full,
          sendText: (typeof o === "object" && o.sendText) || `${idx + 1}. ${split.full}`
        };
      }),
      kind: "manual",
      signature: hashString(JSON.stringify(payload))
    };
  }

  const core = {
    VERSION, STYLE_ID, ROOT_ID, STORAGE_KEY, SETTLE_MS, MIN_OPTIONS, MAX_OPTIONS,
    hashString, stripCodeFences, cleanInlineMarkdown, splitOptionTitleAndDesc,
    matchOptionLine, hasQuestionSignal, parseQuestionBlock,
    composeReplyText, extractTextFromMessageElement, normalizeManualPayload
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (root) {
    root.__antumiQuestionPopupCore = core;
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.parser = core;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
