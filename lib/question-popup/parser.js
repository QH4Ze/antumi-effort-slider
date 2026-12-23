(function (root) {
  "use strict";

  const VERSION = "1.0.0";
  const STYLE_ID = "antumi-question-popup-styles";
  const ROOT_ID = "antumi-question-popup-root";
  const SETTLE_MS = 750;
  const MIN_OPTIONS = 2;
  const MAX_OPTIONS = 8;

  const QUESTION_HINT_RE =
    /[?？]|(?:请选择|请选|选哪|哪一项|哪一个|哪一种|哪种|更倾向|更偏好|更喜欢|想选|偏向哪|想要哪|回复(?:数字|编号|选项|字母|[1-9A-Za-z])|告诉(?:我|一下).{0,10}(?:哪|选|倾向|方案)|你(?:倾向|想选|希望选|决定选|会选))|\b(?:which\s+(?:one|option|approach|way|style|plan)|choose\s+(?:one|an\s+option|between|from)|select\s+(?:one|an\s+option)|pick\s+(?:one|your)|do\s+you\s+prefer|would\s+you\s+(?:prefer|like|choose)|reply\s+with|let\s+me\s+know\s+which)\b/i;

  const NON_QUESTION_LEAD_RE =
    /(?:步骤|原因|改动|修改|变更|总结|清单|示例|结果|说明|注意事项|优点|缺点|包括|例如|已完成|steps|summary|changes|examples|results)(?:如下|包括)?[：:]?$/i;

  const OPTIONS_HEADING_RE = /^(?:可选项|选项|可选方案|方案|可选|options|choices)(?:如下|包括|有)?[：:]?$/i;
  const REPLY_HINT_RE = /回复\s*(?:数字|编号|选项|字母|[1-9A-H])|\breply with\b/i;
  const PERSONAL_CHOICE_RE = /[你您](?:更|会|想要?|希望|打算|准备|要|决定|比较){0,2}(?:让我|先|按)?(?:选[择用]?|采用|使用|用|喜欢|偏好|倾向于?|要|先?做|先?看|先?试|先?处理)(?:以下|下面)?(?:哪一?[种个项款条步]|什么)|(?:希望|想要?|打算|倾向于?|偏好|需要(?:我|先)?)(?:按|用)?(?:选[择用]?|采用|使用|用|走|做|处理)?(?:以下|下面)?哪一?[种个项款条步]|选[择用]?哪|\bwhich .{0,40}do you (?:want|prefer)\b|\bwhich\s+(?:one|option|approach|way|style|plan|strategy)\s+(?:should|would|do)\b/i;
  const ANSWER_RE = /^(?:答案(?:是|为|[:：])|正确答案|结论(?:是|为|[:：])|(?:两者|二者|以上选项)都|the (?:correct )?answer (?:is|:))/i;
  const BACK_REFERENCE_RE = /(?:哪一?[个项种条款边]|哪)(?:方案|选项|方式|版本|路线)?(?:呢|好)?[？?。！!]?$|(?:上述|以上|前者|后者|二选一|请选)|\b(?:which (?:one|option|approach|plan)|which do you prefer|choose one|pick one|select one)\b/i;
  const OBJECTIVE_Q_RE = /(?:最常见|最容易|原因|导致|因素|区别|发生)(?!.*(?:[你您]|请选|选哪|倾向|偏好|回复))/i;
  const LIST_REF_RE = /哪一?[个项种条款边]|选哪|请选|二选一|上述|以上|\bwhich\b/i;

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
      .replace(/^\*\*([^*]{1,160})\*\*/, "$1")
      .replace(/^__([^_]{1,160})__/, "$1")
      .trim();

    let m = unwrapped.match(/^(?:[（(](\d{1,2})[）)]|(\d{1,2})\s*[.、)）:：])\s*(.+)$/);
    if (m) {
      const num = Number(m[1] || m[2]);
      const body = m[3].trim();
      if (num >= 1 && num <= 12 && body) return { kind: "num", order: num, key: String(num), rawBody: body };
    }

    m = unwrapped.match(/^(?:(方案|选项|Option)\s*)?(?:[（(]([A-Ha-h])[）)]|([A-Ha-h])(\s*[（(][^）)]{1,12}[）)])?\s*[.、)）:：])\s*(.+)$/i);
    if (m) {
      const ch = (m[2] || m[3]).toUpperCase();
      const tag = (m[4] || "").trim();
      const body = tag ? `${tag}${m[5].trim()}` : m[5].trim();
      const code = ch.charCodeAt(0) - 64;
      if (code >= 1 && code <= 8 && body) return { kind: "alpha", order: code, key: ch, rawBody: body, explicit: !!m[1] };
    }

    m = unwrapped.match(/^(方案|选项|Option)\s*(\d{1,2})(\s*[（(][^）)]{1,12}[）)])?\s*[.、:：\-—–]\s*(.+)$/i);
    if (m) {
      const num = Number(m[2]);
      const tag = (m[3] || "").trim();
      const body = tag ? `${tag}${m[4].trim()}` : m[4].trim();
      if (num >= 1 && num <= 12 && body) return { kind: "num", order: num, key: String(num), rawBody: body, explicit: true };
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

  function matchesPrompt(question, items, trailing, hasOtherPrompt) {
    if (/^(?:为什么|为何|怎么回事|why\b)/i.test(question)) return false;
    const keys = question.match(/(?:方案|选项|Option)\s*([A-H1-9])\s*(?:还是|或是?|\/|\bor\b)\s*(?:方案|选项|Option)?\s*([A-H1-9])(?![\w+])/i)
      || question.match(/(?:选|用|要|prefer|choose|pick|select)\s*([A-H1-9])\s*(?:还是|或是?|\/|\bor\b)\s*([A-H1-9])(?![\w+])/i)
      || question.match(/\b([A-H1-9])\s*(?:还是|或是?|\bor\b)\s*([A-H1-9])\b/i);
    if (keys) return keys.slice(1).every(k => items.some(item => item.key === k.toUpperCase()));
    // 题干直接写出“浅色还是深色”且未泛指列表时，不把旁边另一组列表当作这两个答案。
    if ((/还是|\bor\b/i.test(question)) && !LIST_REF_RE.test(question)) {
      const named = items.filter(item => {
        const title = cleanInlineMarkdown(item.bodyLines[0]).split(/[：:（(—]/)[0].trim();
        return title && question.toLowerCase().includes(title.toLowerCase());
      });
      return named.length >= 2;
    }
    const personal = PERSONAL_CHOICE_RE.test(question);
    const refScheme = question.match(/(?:方案|选项|Option)\s*([A-H1-9])(?![\w+])/i);
    const confirmsOption = !!(refScheme && items.some(item => item.key === refScheme[1].toUpperCase()) &&
      /(?:确认|采用|选择|选|用|按|走|行吗|可以吗|好吗|吗[?？]|是否|要不要|\b(?:confirm|proceed|go with|use)\b)/i.test(question));
    if (trailing) {
      if (OBJECTIVE_Q_RE.test(question)) return false;
      if (BACK_REFERENCE_RE.test(question) || REPLY_HINT_RE.test(question) || confirmsOption) return true;
      // 带主题名的尾问可以引用前面的列表，但不能借走上一道前置问题的选项。
      return personal && !hasOtherPrompt;
    }
    if (/吗[?？]$|是否|要不要|能不能/.test(question) && !/选|哪/.test(question)) {
      return items.some(item => /^(?:不|否|暂|取消|稍后|以后|跳过|先不|拒绝)/.test(cleanInlineMarkdown(item.bodyLines[0])));
    }
    // 问号仅用于定位段落。只有明确邀请选择的措辞才值得添加入口。
    return personal || REPLY_HINT_RE.test(question) ||
      /(?:请选|^(?:先选|选择|用什么|选什么)|更倾向|更偏好|更喜欢|你(?:想|要|希望|喜欢|建议|打算).{0,12}哪|二选一)|\b(?:which do you|do you prefer|would you (?:prefer|like|choose)|pick|choose|select)\b/i.test(question);
  }

  function isContinuationLine(raw) {
    return typeof raw === "string" && (/^\s{2,}/.test(raw) || /^\t/.test(raw)) && !matchOptionLine(raw);
  }

  function normalizeQuestionLines(rawText) {
    const lines = stripCodeFences(rawText).split("\n").filter(line => line.trim());
    // 区分「1. 题干？ / A. 选项」和普通编号列表中的问句。
    for (let i = 0; i < lines.length - 2; i++) {
      const heading = matchOptionLine(lines[i]);
      if (!heading || !/[?？]$/.test(cleanInlineMarkdown(heading.rawBody))) continue;
      let nextIdx = i + 1;
      if (OPTIONS_HEADING_RE.test(cleanInlineMarkdown(lines[nextIdx]))) nextIdx++;
      const first = matchOptionLine(lines[nextIdx]);
      if (first && first.order <= 1 && first.kind !== heading.kind) lines[i] = heading.rawBody;
    }
    return lines;
  }

  function parseQuestionBlock(rawText) {
    const lines = normalizeQuestionLines(rawText);
    return parseLines(lines, findLastPrompt(lines));
  }

  function parseLines(lines, prompt, span) {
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
      let detailCount = 0;

      while (j < lines.length) {
        const raw = lines[j];
        const trimmed = raw.trim();
        const matched = matchOptionLine(raw);
        if (matched && matched.kind === first.kind && (first.kind === "bullet" || matched.order === expected)) {
          items.push({ kind: matched.kind, key: matched.kind === "bullet" ? String(items.length + 1) : matched.key, bodyLines: [matched.rawBody] });
          if (first.kind !== "bullet") expected++;
          detailCount = 0;
          j++;
          continue;
        }
        if (j !== prompt && items.length > 0 && (/^\s{2,}/.test(raw) || /^\t/.test(raw)) && !matched) {
          items[items.length - 1].bodyLines.push(trimmed);
          j++;
          continue;
        }
        if (first.explicit && j !== prompt && items.length > 0 && detailCount < 24 &&
            (matched?.kind === "bullet" || (!matched && !hasQuestionSignal(cleanInlineMarkdown(raw)) && !ANSWER_RE.test(cleanInlineMarkdown(raw))))) {
          detailCount++;
          j++;
          continue;
        }
        break;
      }

      const trailing = j === prompt && !hasFollowingList && following === prompt + 1;
      if ((startIdx === following || trailing) && items.length >= MIN_OPTIONS && items.length <= MAX_OPTIONS) {
        const lead = cleanInlineMarkdown(lines[startIdx - 1]);
        const hasOptionsLead = OPTIONS_HEADING_RE.test(lead);
        if (trailing && !hasOptionsLead && NON_QUESTION_LEAD_RE.test(lead)) return null;
        if (ANSWER_RE.test(cleanInlineMarkdown(lines[trailing ? prompt + 1 : j]))) return null;
        const hasOtherPrompt = hasQuestionSignal(lead) && !matchOptionLine(lines[startIdx - 2]);
        if (!matchesPrompt(question, items, trailing, hasOtherPrompt)) return null;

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
          if (span) span.start = trailing ? (hasOptionsLead ? startIdx - 1 : startIdx) : prompt;
          return { question, options, kind: first.kind, signature: hashString(JSON.stringify([question, options.map(o => o.sendText)])) };
        }
      }
      i = Math.max(j, i + 1);
    }

    return null;
  }

  function parseQuestionnaire(rawText) {
    const lines = normalizeQuestionLines(rawText);
    const span = {};
    const last = parseLines(lines, findLastPrompt(lines), span);
    if (!last) return [];
    const questions = [last];
    // 从上一组的边界向前回溯，前问和尾问都必须紧邻自己的完整选项组。
    let end = span.start;
    while (end > 0) {
      const lastLine = lines[end - 1];
      const trailing = !matchOptionLine(lastLine) && !isContinuationLine(lastLine);
      const listEnd = trailing ? end - 1 : end;
      let start = listEnd;
      let count = 0;
      while (start > 0) {
        const line = lines[start - 1];
        if (matchOptionLine(line)) { count++; start--; continue; }
        if (isContinuationLine(line)) {
          let k = start - 2;
          while (k >= 0 && isContinuationLine(lines[k])) k--;
          if (k >= 0 && matchOptionLine(lines[k])) { start--; continue; }
        }
        break;
      }
      if (count < MIN_OPTIONS || count > MAX_OPTIONS) break;
      const lead = cleanInlineMarkdown(lines[start - 1]);
      const hasOptionsLead = OPTIONS_HEADING_RE.test(lead);
      if (!trailing) {
        if (hasOptionsLead) start--;
        start--;
      } else if (hasOptionsLead) {
        start--;
      } else if (NON_QUESTION_LEAD_RE.test(lead)) break;
      const prompt = trailing ? end - 1 : start;
      if (start < 0 || !hasQuestionSignal(lines[prompt])) break;
      const previous = parseLines(lines.slice(start, end), prompt - start);
      if (!previous || previous.options.length !== count) break;
      questions.push(previous);
      end = start;
    }
    return questions.reverse();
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
          // Markdown 有序题号下的嵌套列表是该题的选项，而不是下一道题。
          const nested = c.querySelector?.(":scope > ol, :scope > ul");
          if (nested && hasQuestionSignal(liText) && !/^(?:方案|选项|Option)\s*[A-H\d]/i.test(liText)) {
            out.push(liText);
            walk(nested);
          } else if (liText) {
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
        const raw = typeof o === "string" ? o : (o?.full || o?.title || "");
        const split = splitOptionTitleAndDesc(raw);
        return {
          index: idx,
          key: String(idx + 1),
          badge: String(idx + 1),
          title: o?.title || split.title,
          desc: o?.desc || split.desc,
          full: split.full,
          sendText: o?.sendText || `${idx + 1}. ${split.full}`
        };
      }),
      kind: "manual",
      signature: hashString(JSON.stringify(payload))
    };
  }

  function normalizeQuestionnaire(payload) {
    if (typeof payload === "string") return parseQuestionnaire(payload);
    const items = Array.isArray(payload?.questions) ? payload.questions : [payload];
    const questions = items.map(item => normalizeManualPayload(item && {
      ...item, question: item.question || item.title, options: item.options ?? []
    }));
    return questions.every(Boolean) ? questions : [];
  }

  const core = {
    VERSION, STYLE_ID, ROOT_ID, SETTLE_MS, MIN_OPTIONS, MAX_OPTIONS,
    hashString, stripCodeFences, cleanInlineMarkdown, splitOptionTitleAndDesc,
    matchOptionLine, hasQuestionSignal, parseQuestionBlock, parseQuestionnaire, normalizeQuestionnaire,
    composeReplyText, extractTextFromMessageElement, normalizeManualPayload
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (root) {
    root.__antumiQuestionPopupCore = core;
    root.__antumiQuestionPopup = root.__antumiQuestionPopup || {};
    root.__antumiQuestionPopup.parser = core;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
