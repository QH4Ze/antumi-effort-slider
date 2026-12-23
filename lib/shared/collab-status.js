(function (root) {
  "use strict";

  function hasOpenQuestions(questions) {
    return Array.isArray(questions) && questions.some((q) => q && (q.open || q.answer == null));
  }

  function hasWaitingPayload(waiting) {
    if (!waiting) return false;
    if (Array.isArray(waiting)) return waiting.length > 0;
    if (typeof waiting === "object") return Object.keys(waiting).length > 0;
    return !!waiting;
  }

  function classifyState(state, waiting, error, questions) {
    const s = String(state || "").toLowerCase().trim();
    if (s === "failed" || s === "error" || (error && String(error).trim() && s !== "completed" && s !== "done")) return "error";
    if (s === "cancelled" || s === "canceled" || s === "abandoned") return "cancelled";
    if (s === "awaiting" || s === "paused" || hasOpenQuestions(questions) || (hasWaitingPayload(waiting) && !["completed", "done", "accepted"].includes(s))) return "awaiting";
    if (["running", "starting", "queued", "in_progress", "active", "streaming", "pending"].includes(s)) return "running";
    if (["completed", "done", "accepted", "finished", "settled"].includes(s)) return "done";
    return "idle";
  }

  function stateLabel(status, isDiscussion) {
    if (status === "running") return "进行中";
    if (status === "awaiting") return isDiscussion ? "已暂停" : "等待回复";
    if (status === "error") return "出错";
    if (status === "cancelled") return "已取消";
    if (status === "done") return isDiscussion ? "已完成" : "已回复";
    return "空闲";
  }

  function toneColor(tone) {
    if (tone === "error") return "#ef4444";
    if (tone === "awaiting") return "#f59e0b";
    if (tone === "running") return "#22c55e";
    return "#64748b";
  }

  function formatDuration(ms) {
    const v = Math.max(0, Number(ms) || 0);
    if (v < 1000) return "<1s";
    const sec = Math.round(v / 1000);
    if (sec < 60) return `${sec}s`;
    const min = Math.floor(sec / 60);
    const remSec = sec % 60;
    if (min < 60) return remSec >= 10 && min < 5 ? `${min}分${remSec}秒` : `${min} 分钟`;
    const hr = Math.floor(min / 60);
    const remMin = min % 60;
    return remMin ? `${hr}小时${remMin}分` : `${hr} 小时`;
  }

  function formatClock(ts) {
    const n = Number(ts);
    if (!n || !Number.isFinite(n)) return "";
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return "";
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function formatShortDateClock(ts, nowMs) {
    const n = Number(ts);
    if (!n || !Number.isFinite(n)) return "";
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return "";
    const now = new Date(nowMs || Date.now());
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    const hm = formatClock(n);
    return sameDay ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  }

  function buildSummaryText(raw, maxLen = 110) {
    const oneLine = String(raw || "").replace(/\s+/g, " ").trim();
    if (!oneLine) return "";
    return oneLine.length <= maxLen ? oneLine : `${oneLine.slice(0, maxLen)}…`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  const api = {
    hasOpenQuestions,
    hasWaitingPayload,
    classifyState,
    stateLabel,
    toneColor,
    formatDuration,
    formatClock,
    formatShortDateClock,
    buildSummaryText,
    escapeHtml
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiShared = root.__antumiShared || {};
    root.__antumiShared.collabStatus = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
