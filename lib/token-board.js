(function (root) {
  "use strict";

  const VERSION = "1.2.0";
  const STYLE_ID = "antumi-token-board-styles";
  const STORAGE_KEY = "antumi.tokenBoard.state.v1";
  const REFRESH_SIGNAL = "__ANTUMI_TOKEN_BOARD_REFRESH__";
  const BOOK_TOKENS = 638000;

  const MODEL_PALETTE = [
    "#e84a9b", "#5b84b1", "#76b947", "#22c1dc", "#3b82f6", "#38bdf8",
    "#a855f7", "#f59e0b", "#ef4444", "#10b981", "#f472b6", "#6366f1",
    "#14b8a6", "#fb923c", "#84cc16", "#ec4899"
  ];

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }

  function formatTokens(n) {
    const v = Math.max(0, Number(n) || 0);
    if (v >= 1e9) return `${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
    if (v >= 1e6) {
      const m = v / 1e6;
      return `${m >= 100 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, "")}M`;
    }
    if (v >= 1e3) {
      const k = v / 1e3;
      return `${k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")}k`;
    }
    return String(Math.round(v));
  }

  function formatCount(n) {
    return Math.round(Math.max(0, Number(n) || 0)).toLocaleString("en-US");
  }

  function niceCeiling(maxVal) {
    const v = Math.max(1, Number(maxVal) || 0);
    const exp = Math.pow(10, Math.floor(Math.log10(v)));
    const frac = v / exp;
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 1.2) nice = 1.2;
    else if (frac <= 1.5) nice = 1.5;
    else if (frac <= 2) nice = 2;
    else if (frac <= 2.5) nice = 2.5;
    else if (frac <= 4) nice = 4;
    else if (frac <= 5) nice = 5;
    else if (frac <= 8) nice = 8;
    else nice = 10;
    return nice * exp;
  }

  function computeBookCount(totalTokens) {
    return Math.max(0, Math.round((Number(totalTokens) || 0) / BOOK_TOKENS));
  }

  function localDayStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDayStr(dayStr) {
    const [y, m, d] = String(dayStr).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function addDays(date, delta) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
    return d;
  }

  function formatZhMonthDay(dayStr) {
    const [, m, d] = String(dayStr).split("-").map(Number);
    return `${m}月${d}日`;
  }

  function formatResetCountdown(resetAt, nowMs) {
    if (!resetAt || !Number.isFinite(resetAt)) return "";
    const diff = resetAt - (nowMs || Date.now());
    if (diff <= 0) return "即将重置";
    const mins = Math.round(diff / 60000);
    if (mins < 60) return `${mins}分钟`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return remMins ? `${hours}小时${remMins}分` : `${hours}小时`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours ? `${days}天${remHours}小时` : `${days}天`;
  }

  function buildHeatmapDays(dayTotalsMap, nowDate, weeks = 26) {
    const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const todayDow = today.getDay();
    const totalCells = (weeks - 1) * 7 + (todayDow + 1);
    const start = addDays(today, -(totalCells - 1));
    const cells = [];
    let maxVal = 0;
    for (let i = 0; i < totalCells; i++) {
      const dt = addDays(start, i);
      const key = localDayStr(dt);
      const info = dayTotalsMap.get(key) || { total: 0, requests: 0 };
      if (info.total > maxVal) maxVal = info.total;
      cells.push({
        day: key,
        col: Math.floor(i / 7),
        row: i % 7,
        total: info.total,
        requests: info.requests,
        level: 0
      });
    }
    const nonZero = cells.filter((c) => c.total > 0).map((c) => c.total).sort((a, b) => a - b);
    const q = (p) => nonZero.length ? nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * p))] : 0;
    const t1 = q(0.25), t2 = q(0.55), t3 = q(0.82);
    for (const c of cells) {
      if (c.total <= 0) c.level = 0;
      else if (c.total <= t1) c.level = 1;
      else if (c.total <= t2) c.level = 2;
      else if (c.total <= t3) c.level = 3;
      else c.level = 4;
    }
    return { cells, weeks, maxVal };
  }

  function buildBoardViewModel(snapshot, opts = {}) {
    const nowDate = opts.now instanceof Date ? opts.now : new Date(opts.now || Date.now());
    const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const range = opts.range === "7d" || opts.range === "all" ? opts.range : "30d";
    const selectedProject = opts.project && opts.project !== "__all__" ? opts.project : "__all__";
    const projects = Array.isArray(snapshot?.projects) ? snapshot.projects : [];
    const models = Array.isArray(snapshot?.models) ? snapshot.models : [];
    const rows = Array.isArray(snapshot?.rows) ? snapshot.rows : [];
    const sessions = Array.isArray(snapshot?.sessions) ? snapshot.sessions : [];

    const rangeDays = range === "7d" ? 7 : range === "30d" ? 30 : 0;
    const minDayStr = rangeDays > 0 ? localDayStr(addDays(today, -(rangeDays - 1))) : null;

    const projectTotals = new Map();
    for (const p of projects) projectTotals.set(p, 0);
    for (const r of rows) {
      if (minDayStr && r.d < minDayStr) continue;
      const pName = projects[r.p] || "未分组";
      projectTotals.set(pName, (projectTotals.get(pName) || 0) + (r.in || 0) + (r.out || 0));
    }
    const projectList = [...projectTotals.entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

    const heatmapDayMap = new Map();
    for (const r of rows) {
      const pName = projects[r.p] || "未分组";
      if (selectedProject !== "__all__" && pName !== selectedProject) continue;
      const tot = (r.in || 0) + (r.out || 0);
      const cur = heatmapDayMap.get(r.d) || { total: 0, requests: 0 };
      cur.total += tot;
      cur.requests += (r.n || 0);
      heatmapDayMap.set(r.d, cur);
    }
    const heatmap = buildHeatmapDays(heatmapDayMap, today, 26);

    const filteredRows = rows.filter((r) => {
      if (minDayStr && r.d < minDayStr) return false;
      if (selectedProject !== "__all__" && (projects[r.p] || "未分组") !== selectedProject) return false;
      return true;
    });

    let totalInput = 0, totalOutput = 0, totalCacheRead = 0, totalRequests = 0, subTokens = 0;
    const activeDaySet = new Set();
    const modelAgg = new Map();
    const dailyMap = new Map();

    for (const r of filteredRows) {
      const inp = r.in || 0;
      const out = r.out || 0;
      const tot = inp + out;
      const cr = r.cr || 0;
      const req = r.n || 0;
      const mName = models[r.m] || "Unknown";

      totalInput += inp;
      totalOutput += out;
      totalCacheRead += cr;
      totalRequests += req;
      subTokens += (r.sub || 0);
      if (tot > 0 || req > 0) activeDaySet.add(r.d);

      let ma = modelAgg.get(mName);
      if (!ma) { ma = { model: mName, input: 0, output: 0, cacheRead: 0, total: 0, requests: 0 }; modelAgg.set(mName, ma); }
      ma.input += inp;
      ma.output += out;
      ma.cacheRead += cr;
      ma.total += tot;
      ma.requests += req;

      let dm = dailyMap.get(r.d);
      if (!dm) { dm = { day: r.d, total: 0, input: 0, output: 0, cacheRead: 0, requests: 0, byModel: new Map() }; dailyMap.set(r.d, dm); }
      dm.total += tot;
      dm.input += inp;
      dm.output += out;
      dm.cacheRead += cr;
      dm.requests += req;
      dm.byModel.set(mName, (dm.byModel.get(mName) || 0) + tot);
    }

    const totalTokens = totalInput + totalOutput;
    const sessionSet = new Set();
    for (const s of sessions) {
      const [d, pIdx, sId] = s;
      if (minDayStr && d < minDayStr) continue;
      if (selectedProject !== "__all__" && (projects[pIdx] || "未分组") !== selectedProject) continue;
      sessionSet.add(sId);
    }

    const modelList = [...modelAgg.values()]
      .sort((a, b) => b.total - a.total)
      .map((m, idx) => ({
        ...m,
        color: MODEL_PALETTE[idx % MODEL_PALETTE.length],
        cachePct: m.input > 0 ? Math.round((m.cacheRead / m.input) * 100) : 0,
        sharePct: totalTokens > 0 ? (m.total / totalTokens) * 100 : 0
      }));
    const modelColorMap = new Map(modelList.map((m) => [m.model, m.color]));

    let startDay;
    if (rangeDays > 0) {
      startDay = addDays(today, -(rangeDays - 1));
    } else if (dailyMap.size > 0) {
      const sortedDays = [...dailyMap.keys()].sort();
      startDay = parseDayStr(sortedDays[0]);
    } else {
      startDay = addDays(today, -29);
    }
    const daySpan = Math.max(1, Math.round((today.getTime() - startDay.getTime()) / 86400000) + 1);
    // 异常跨度不补齐数万空白日，保留有用量的日期与完整汇总。
    const sparseDays = daySpan > 3660 ? [...dailyMap.keys()].sort() : null;
    const seriesDays = [];
    for (let i = 0; i < (sparseDays?.length ?? daySpan); i++) {
      const dStr = sparseDays ? sparseDays[i] : localDayStr(addDays(startDay, i));
      const dm = dailyMap.get(dStr);
      const segments = [];
      if (dm) {
        const ordered = [...dm.byModel.entries()].sort((a, b) => b[1] - a[1]);
        for (const [mName, val] of ordered) {
          if (val > 0) segments.push({ model: mName, tokens: val, color: modelColorMap.get(mName) || "#5b84b1" });
        }
      }
      seriesDays.push({
        day: dStr,
        label: formatZhMonthDay(dStr),
        total: dm ? dm.total : 0,
        input: dm ? dm.input : 0,
        output: dm ? dm.output : 0,
        cacheRead: dm ? dm.cacheRead : 0,
        requests: dm ? dm.requests : 0,
        segments
      });
    }

    const maxDayTokens = seriesDays.reduce((m, d) => Math.max(m, d.total), 0);
    const yMax = niceCeiling(Math.max(maxDayTokens, 1000));

    const cacheHitRate = totalInput > 0 ? (totalCacheRead / totalInput) * 100 : 0;
    const subPct = totalTokens > 0 ? Math.round((subTokens / totalTokens) * 100) : 0;

    return {
      range,
      selectedProject,
      projectList,
      kpis: {
        sessions: sessionSet.size,
        messages: totalRequests,
        totalTokens,
        totalInput,
        totalOutput,
        subTokens,
        mainPct: 100 - subPct,
        subPct,
        activeDays: activeDaySet.size,
        cacheHitRate,
        topModel: modelList[0]?.model || "—"
      },
      books: computeBookCount(totalTokens),
      heatmap,
      seriesDays,
      yMax,
      modelList,
      quotas: Array.isArray(snapshot?.quotas) ? snapshot.quotas : []
    };
  }

  function formatQuotaCard(q, nowMs) {
    const agentTitles = { antigravity: "Gemini", codex: "Codex", claude: "Claude" };
    let title = q.group || agentTitles[q.agent] || q.agent;
    if (q.group === "Claude and GPT models") title = "Claude / GPT";
    if (q.agent === "antigravity" && !q.group) title = "Gemini";
    const winLabel = q.windowKind === "weekly" ? "7 天窗口" : "5 小时窗口";
    const rem = clamp(Math.round(Number(q.remaining) || 0), 0, 100);
    const badge = rem >= 50 ? { text: "充裕", tone: "ok" } : rem >= 20 ? { text: "偏紧", tone: "warn" } : { text: "紧张", tone: "low" };
    const cd = formatResetCountdown(q.resetAt, nowMs);
    const meta = cd ? `${rem}% · ${cd}` : `${rem}%`;
    return { title, winLabel, rem, badge, meta, identity: q.identity || "", windowKind: q.windowKind, agent: q.agent };
  }

  function buildSnapshotFromRpc(history, usageList, perModelHistories = []) {
    const generatedAt = Date.now();
    const projects = [];
    const projIdx = new Map();
    const getP = (name) => {
      let i = projIdx.get(name);
      if (i === undefined) { i = projects.length; projIdx.set(name, i); projects.push(name); }
      return i;
    };
    const models = [];
    const modIdx = new Map();
    const getM = (name) => {
      let i = modIdx.get(name);
      if (i === undefined) { i = models.length; modIdx.set(name, i); models.push(name); }
      return i;
    };

    const pAll = getP("本机汇总");
    const rows = [];
    const sessions = [];
    const sessionKeys = new Set();
    const histSessions = Array.isArray(history?.sessions) ? history.sessions : [];
    for (const s of histSessions) {
      const d = s.at ? localDayStr(new Date(s.at)) : localDayStr(new Date());
      const sid = String(s.session || `${s.agent || "a"}-${s.at || Math.random()}`);
      const k = `${d}|${pAll}|${sid}`;
      if (!sessionKeys.has(k)) { sessionKeys.add(k); sessions.push([d, pAll, sid]); }
    }
    const histDays = Array.isArray(history?.days) ? history.days : [];
    const histModels = Array.isArray(history?.models) ? history.models : [];

    const dayRem = new Map();
    for (const d of histDays) {
      dayRem.set(d.day, {
        in: Math.max(0, Number(d.input) || 0),
        out: Math.max(0, Number(d.output) || 0),
        cr: Math.max(0, Number(d.cacheRead) || 0),
        cw: Math.max(0, Number(d.cacheWrite) || 0),
        n: Math.max(0, Number(d.requests) || 0)
      });
    }

    const usedModelNames = new Set();
    for (const entry of perModelHistories) {
      if (!entry || !entry.model || !Array.isArray(entry.days) || !entry.days.length) continue;
      usedModelNames.add(entry.model);
      const mIdx = getM(entry.model);
      for (const d of entry.days) {
        const inp = Math.max(0, Number(d.input) || 0);
        const out = Math.max(0, Number(d.output) || 0);
        const cr = Math.max(0, Number(d.cacheRead) || 0);
        const cw = Math.max(0, Number(d.cacheWrite) || 0);
        const n = Math.max(0, Number(d.requests) || 0);
        if (inp + out + n === 0) continue;
        rows.push({ d: d.day, p: pAll, m: mIdx, a: entry.agent || "unknown", in: inp, out, cr, cw, n, sub: 0 });
        const rem = dayRem.get(d.day);
        if (rem) {
          rem.in = Math.max(0, rem.in - inp);
          rem.out = Math.max(0, rem.out - out);
          rem.cr = Math.max(0, rem.cr - cr);
          rem.cw = Math.max(0, rem.cw - cw);
          rem.n = Math.max(0, rem.n - n);
        }
      }
    }

    const remainingModels = new Set(histModels
      .filter(m => m?.model && !usedModelNames.has(m.model) && (m.input > 0 || m.output > 0 || m.requests > 0))
      .map(m => m.model));
    const fallbackModel = remainingModels.size === 1 ? [...remainingModels][0]
      : remainingModels.size || usedModelNames.size ? "其他模型" : "全部模型";
    for (const [day, rem] of dayRem.entries()) {
      if (rem.in + rem.out + rem.n <= 0) continue;
      const mIdx = getM(fallbackModel);
      rows.push({ d: day, p: pAll, m: mIdx, a: "unknown", in: rem.in, out: rem.out, cr: rem.cr, cw: rem.cw, n: rem.n, sub: 0 });
    }

    for (const m of histModels) {
      const mName = m.model || `${m.agent || "unknown"}`;
      if (usedModelNames.has(mName)) continue;
      const inp = Math.max(0, Number(m.input) || 0);
      const out = Math.max(0, Number(m.output) || 0);
      if (inp + out === 0) continue;
      getM(mName);
    }

    const quotas = [];
    if (Array.isArray(usageList)) {
      for (const ag of usageList) {
        if (!ag || !Array.isArray(ag.windows)) continue;
        for (const w of ag.windows) {
          const used = clamp(Number(w.usedPercent) || 0, 0, 100);
          quotas.push({
            agent: ag.agent || "unknown",
            account: ag.account || "default",
            windowKind: w.kind || "session",
            group: w.model || null,
            used,
            remaining: Math.round(Math.max(0, 100 - used) * 10) / 10,
            resetAt: typeof w.resetsAt === "number" ? w.resetsAt : null,
            at: ag.updatedAt || generatedAt,
            identity: ag.plan || ag.account || ""
          });
        }
      }
    }

    return { version: 1, source: "rpc", generatedAt, dbExists: true, projects, models, rows, sessions, quotas, error: null };
  }

  function resolveBoardViewModel(snap, state, onPersist) {
    const data = snap || { projects: [], models: [], rows: [], sessions: [], quotas: [] };
    let vm = buildBoardViewModel(data, { range: state.range, project: state.project, now: state.now });
    if (snap && state.project !== "__all__" && !vm.projectList.some((p) => p.name === state.project)) {
      state.project = "__all__";
      if (typeof onPersist === "function") onPersist(state);
      vm = buildBoardViewModel(data, { range: state.range, project: state.project, now: state.now });
    }
    return vm;
  }

  const core = {
    VERSION, STORAGE_KEY, REFRESH_SIGNAL, MODEL_PALETTE,
    formatTokens, formatCount, niceCeiling, computeBookCount,
    formatZhMonthDay, formatResetCountdown, buildHeatmapDays,
    buildBoardViewModel, resolveBoardViewModel, formatQuotaCard, buildSnapshotFromRpc
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (root) root.__antumiTokenBoardCore = core;
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiTokenBoardDestroy === "function") {
    try { window.__antumiTokenBoardDestroy(); } catch {}
  }

  const CSS_TEXT = `
.atb-card{--atb-bg:#111318;--atb-surface:#161922;--atb-border:rgba(255,255,255,.09);--atb-border-soft:rgba(255,255,255,.06);--atb-text:#f1f5f9;--atb-sub:#8b95a7;--atb-muted:#647084;--atb-pill-bg:rgba(255,255,255,.08);--atb-hover:rgba(255,255,255,.05);--atb-accent:#3b82f6;--atb-hm0:#1a1e29;--atb-hm1:#1c3153;--atb-hm2:#244c8a;--atb-hm3:#3471d6;--atb-hm4:#5698ff;width:min(var(--chat-width,680px),100%);max-height:clamp(240px,calc(100vh - 295px),430px);margin:2px auto 0;padding:clamp(9px,1.2vh,12px) clamp(11px,1.6vw,15px);border-radius:14px;background:var(--atb-bg);border:1px solid var(--atb-border);color:var(--atb-text);font-family:inherit;font-size:12px;line-height:1.4;text-align:left;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1vh,9px);flex-shrink:0;box-shadow:0 10px 28px rgba(0,0,0,.22);position:relative;overflow:hidden}
.chat-draft-view:has([data-atb-card]) .chat-draft-tail{display:none!important}
.chat-draft-view:has([data-atb-card]) > .chat-draft{flex:1 1 auto!important;min-height:0!important;padding-bottom:6px!important;mask-image:none!important;-webkit-mask-image:none!important;animation:none!important}
.chat-draft-view:has([data-atb-card]) .chat-dock{min-height:0!important;padding-top:4px!important;padding-bottom:10px!important}
.chat-draft-view:has([data-atb-card]) .chat-input-card{min-height:70px!important}
.chat-draft:has([data-atb-card]) > .chat-draft-mode{margin:6px 0 2px!important}
.chat-draft-start:has([data-atb-card]){margin-top:0!important;min-height:0!important;width:min(var(--chat-width,680px),100%)!important;margin-left:auto!important;margin-right:auto!important;gap:clamp(6px,1vh,10px)!important;justify-content:flex-start!important;padding-bottom:4px!important}
.chat-draft-start:has([data-atb-card]) .chat-draft-agent{height:clamp(56px,7.5vh,72px)!important;flex-basis:clamp(76px,10vw,92px)!important;gap:3px!important;font-size:12px!important}
.chat-draft-start:has([data-atb-card]) .chat-draft-agent .agent-mark{width:20px!important;height:20px!important}
.chat-draft-start:has([data-atb-card]) .chat-draft-title{margin-bottom:-2px!important;font-size:clamp(14px,1.9vh,16px)!important}
@media (max-height:720px){.atb-card{max-height:clamp(210px,calc(100vh - 245px),340px)}.chat-draft-start:has([data-atb-card]) .chat-draft-agent{height:52px!important;flex-direction:row!important;flex-basis:auto!important;padding:0 12px!important;gap:7px!important}}
.detail-empty-body:has([data-atb-card]){display:flex;flex-direction:column;align-items:center;gap:12px;width:min(var(--chat-width,680px),92vw)}
.atb-card.atb-light{--atb-bg:#ffffff;--atb-surface:#f8fafc;--atb-border:rgba(15,23,42,.12);--atb-border-soft:rgba(15,23,42,.07);--atb-text:#0f172a;--atb-sub:#475569;--atb-muted:#64748b;--atb-pill-bg:rgba(15,23,42,.08);--atb-hover:rgba(15,23,42,.045);--atb-hm0:#ebedf0;--atb-hm1:#c6ddff;--atb-hm2:#82b4ff;--atb-hm3:#4589ff;--atb-hm4:#1d63e0;box-shadow:0 8px 26px rgba(15,23,42,.08)}
.atb-card *{box-sizing:border-box}
.atb-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-shrink:0;flex-wrap:nowrap}
.atb-tabs{display:inline-flex;align-items:center;gap:2px;background:rgba(128,136,155,.08);padding:2px;border-radius:8px;flex-shrink:0}
.atb-tab{border:none;background:transparent;color:var(--atb-sub);padding:4px 9px;border-radius:6px;font:inherit;font-size:11.5px;font-weight:500;cursor:pointer;transition:background .15s,color .15s;white-space:nowrap}
.atb-tab:hover{color:var(--atb-text)}
.atb-tab.is-active{background:var(--atb-pill-bg);color:var(--atb-text);font-weight:600}
.atb-proj-wrap{position:relative;flex:1;min-width:110px;max-width:190px}
.atb-proj-btn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 9px;border-radius:7px;border:1px solid var(--atb-border);background:var(--atb-surface);color:var(--atb-text);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;overflow:hidden}
.atb-proj-btn:hover{border-color:rgba(96,165,250,.4)}
.atb-proj-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atb-proj-menu{position:absolute;top:calc(100% + 4px);left:0;min-width:195px;max-width:250px;max-height:min(240px, var(--menu-space, 150px));box-sizing:border-box;overflow-y:auto;padding:4px;border-radius:9px;background:var(--atb-bg);border:1px solid var(--atb-border);box-shadow:0 14px 32px rgba(0,0,0,.45);z-index:50;display:flex;flex-direction:column;gap:1px}
.atb-proj-item{flex-shrink:0;border:none;background:transparent;color:var(--atb-text);padding:5px 8px;border-radius:6px;font:inherit;font-size:11.5px;text-align:left;cursor:pointer;display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden}
.atb-proj-item:hover,.atb-proj-item.is-active{background:#2563eb;color:#ffffff}
.atb-proj-dot{width:5px;height:5px;border-radius:50%;background:#60a5fa;flex-shrink:0}
.atb-proj-item:hover .atb-proj-dot,.atb-proj-item.is-active .atb-proj-dot{background:#ffffff}
.atb-proj-name{overflow:hidden;text-overflow:ellipsis}
.atb-ranges{display:inline-flex;align-items:center;gap:2px;flex-shrink:0}
.atb-range{border:none;background:transparent;color:var(--atb-sub);padding:4px 7px;border-radius:6px;font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
.atb-range:hover{color:var(--atb-text)}
.atb-range.is-active{background:var(--atb-pill-bg);color:var(--atb-text);font-weight:600}
.atb-body{overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:clamp(7px,1.1vh,10px);padding-right:2px;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.25) transparent}
.atb-kpi-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(6px,1vw,8px)}
.atb-kpi{padding:clamp(6px,1vh,9px) clamp(9px,1.2vw,11px);border-radius:9px;background:var(--atb-surface);border:1px solid var(--atb-border-soft);display:flex;flex-direction:column;gap:2px;min-width:0}
.atb-kpi-label{font-size:11px;color:var(--atb-sub)}
.atb-kpi-val{font-size:clamp(14px,2vh,16.5px);font-weight:700;color:var(--atb-text);letter-spacing:-.01em;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atb-kpi-val.is-model{font-size:12.5px;font-weight:650;padding-top:2px}
.atb-kpi-sub{font-size:10.5px;color:var(--atb-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.atb-hm-wrap{position:relative;width:100%}
.atb-hm-grid{display:grid;grid-template-columns:repeat(26,minmax(0,1fr));grid-template-rows:repeat(7,clamp(9px,1.35vh,13px));grid-auto-flow:column;gap:3px;width:100%}
.atb-hm-cell{width:100%;height:100%;border-radius:3px;background:var(--atb-hm0);transition:transform .12s ease,filter .12s ease;cursor:default}
.atb-hm-cell[data-lv="1"]{background:var(--atb-hm1)}
.atb-hm-cell[data-lv="2"]{background:var(--atb-hm2)}
.atb-hm-cell[data-lv="3"]{background:var(--atb-hm3)}
.atb-hm-cell[data-lv="4"]{background:var(--atb-hm4)}
.atb-hm-cell:hover{transform:scale(1.18);filter:brightness(1.2);z-index:2}
.atb-fun{font-size:11.5px;color:var(--atb-sub);margin:0}
.atb-foot{padding-top:8px;border-top:1px solid var(--atb-border-soft);font-size:10.5px;color:var(--atb-muted);display:flex;align-items:center;justify-content:space-between;gap:8px}
.atb-chart-wrap{position:relative;width:100%;height:clamp(124px,20vh,170px);user-select:none}
.atb-chart-svg{width:100%;height:100%;display:block;overflow:visible}
.atb-chart-grid{stroke:var(--atb-border-soft);stroke-width:1}
.atb-chart-axis{fill:var(--atb-muted);font-size:10px;font-variant-numeric:tabular-nums}
.atb-chart-bar{transition:opacity .15s ease}
.atb-chart-bar.is-dim{opacity:.22}
.atb-chart-hit{fill:transparent;cursor:pointer}
.atb-chart-hit:hover{fill:rgba(148,163,184,.08)}
.atb-tooltip{position:fixed;pointer-events:none;z-index:2147483647;padding:8px 10px;border-radius:9px;background:rgba(15,18,26,.96);color:#f1f5f9;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 28px rgba(0,0,0,.45);font-size:11px;line-height:1.45;min-width:155px;max-width:250px;display:none}
.atb-tooltip.is-light{background:rgba(255,255,255,.97);color:#0f172a;border-color:rgba(15,23,42,.14);box-shadow:0 10px 24px rgba(15,23,42,.15)}
.atb-tt-head{display:flex;justify-content:space-between;gap:12px;font-weight:650;margin-bottom:4px}
.atb-tt-sub{font-size:10.5px;opacity:.72;margin-bottom:5px}
.atb-tt-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px}
.atb-tt-m{display:inline-flex;align-items:center;gap:5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atb-dot{width:7px;height:7px;border-radius:2px;flex-shrink:0}
.atb-models{display:flex;flex-direction:column}
.atb-model-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 6px;border-top:1px solid var(--atb-border-soft);border-radius:5px;transition:background .12s}
.atb-model-row:hover{background:var(--atb-hover)}
.atb-model-left{display:flex;align-items:center;gap:7px;min-width:0;flex:1}
.atb-model-name{color:var(--atb-text);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atb-model-right{display:flex;align-items:center;gap:10px;flex-shrink:0;font-variant-numeric:tabular-nums}
.atb-model-meta{color:var(--atb-muted);font-size:11px;white-space:nowrap}
.atb-model-share{color:var(--atb-text);font-weight:650;min-width:38px;text-align:right}
.atb-more-btn{align-self:flex-start;margin-top:4px;border:none;background:transparent;color:var(--atb-sub);padding:4px 6px;border-radius:6px;font:inherit;font-size:11.5px;cursor:pointer}
.atb-more-btn:hover{color:var(--atb-text);background:var(--atb-hover)}
.atb-quota-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.atb-quota-title{font-size:11.5px;color:var(--atb-sub);font-weight:500}
.atb-refresh-btn{border:1px solid var(--atb-border);background:var(--atb-surface);color:var(--atb-text);padding:4px 10px;border-radius:7px;font:inherit;font-size:11px;cursor:pointer;transition:background .15s,border-color .15s}
.atb-refresh-btn:hover{background:var(--atb-hover);border-color:rgba(96,165,250,.45)}
.atb-quota-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.atb-quota-card{padding:11px 12px;border-radius:10px;background:var(--atb-surface);border:1px solid var(--atb-border-soft);display:flex;flex-direction:column;gap:8px}
.atb-quota-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.atb-quota-name{font-size:13px;font-weight:650;color:var(--atb-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atb-badge{font-size:10px;font-weight:600;padding:2px 6px;border-radius:999px;flex-shrink:0}
.atb-badge.is-ok{background:rgba(59,130,246,.18);color:#60a5fa}
.atb-badge.is-warn{background:rgba(245,158,11,.18);color:#fbbf24}
.atb-badge.is-low{background:rgba(239,68,68,.18);color:#f87171}
.atb-quota-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;font-variant-numeric:tabular-nums}
.atb-quota-win{color:var(--atb-muted)}
.atb-quota-pct{color:var(--atb-text);font-weight:600}
.atb-bar{height:5px;border-radius:999px;background:rgba(148,163,184,.16);overflow:hidden}
.atb-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#3b82f6,#60a5fa);transition:width .3s ease}
.atb-empty{padding:24px 12px;text-align:center;color:var(--atb-muted);font-size:12px}
`;

  function isDarkTheme() {
    const html = document.documentElement;
    const explicit = html.dataset.theme || html.getAttribute("data-color-scheme") || "";
    if (/dark/i.test(explicit)) return true;
    if (/light/i.test(explicit)) return false;
    const bg = getComputedStyle(document.body || html).backgroundColor;
    const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255 < 0.5;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function ensureStyles() {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== CSS_TEXT) el.textContent = CSS_TEXT;
  }

  function loadUiState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        tab: ["overview", "models", "quotas"].includes(s.tab) ? s.tab : "overview",
        range: ["all", "30d", "7d"].includes(s.range) ? s.range : "30d",
        project: typeof s.project === "string" ? s.project : "__all__",
        expandedModels: false
      };
    } catch {
      return { tab: "overview", range: "30d", project: "__all__", expandedModels: false };
    }
  }

  function saveUiState(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ tab: st.tab, range: st.range, project: st.project })); } catch {}
  }

  let uiState = loadUiState();
  let snapshot = window.__antumiTokenBoardInitialData || null;
  let hasMainSnapshot = !!(snapshot && snapshot.source !== "rpc");
  let dropdownOpen = false;
  let hoveredModel = null;
  let destroyed = false;
  let refreshTimer = null;
  let refreshing = false;
  let tooltipEl = null;
  let rpcBound = null;
  let rpcUnsub = [];
  let rpcFetchInFlight = false;
  let rpcRetryTimer = null;
  const activeCards = new Set();

  function isRpcClient(v) {
    return !!(v && typeof v === "object" && typeof v.call === "function" && typeof v.on === "function" && Array.isArray(v.features));
  }

  function findAntumiRpc() {
    const rootEl = document.getElementById("root") || document.body;
    if (!rootEl) return null;
    let startFiber = null;
    for (const k of Object.keys(rootEl)) {
      if (k.startsWith("__reactContainer$") || k.startsWith("__reactFiber$")) {
        startFiber = rootEl[k];
        break;
      }
    }
    if (!startFiber && rootEl.firstElementChild) {
      for (const k of Object.keys(rootEl.firstElementChild)) {
        if (k.startsWith("__reactFiber$")) { startFiber = rootEl.firstElementChild[k]; break; }
      }
    }
    if (!startFiber) return null;
    const stack = [startFiber];
    let visited = 0;
    while (stack.length && visited < 2500) {
      const f = stack.pop();
      if (!f) continue;
      visited++;
      if (f.memoizedProps && typeof f.memoizedProps === "object") {
        if (isRpcClient(f.memoizedProps.rpc)) return f.memoizedProps.rpc;
        if (isRpcClient(f.memoizedProps.value)) return f.memoizedProps.value;
      }
      let h = f.memoizedState;
      let hc = 0;
      while (h && hc < 30) {
        hc++;
        const ms = h.memoizedState;
        if (isRpcClient(ms)) return ms;
        if (ms && typeof ms === "object") {
          if (isRpcClient(ms.value)) return ms.value;
          if (isRpcClient(ms.rpc)) return ms.rpc;
          if (isRpcClient(ms.current)) return ms.current;
        }
        if (h.queue && typeof h.queue === "object") {
          if (isRpcClient(h.queue.value)) return h.queue.value;
          if (h.queue.value && typeof h.queue.value === "object" && isRpcClient(h.queue.value.rpc)) return h.queue.value.rpc;
        }
        h = h.next;
      }
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }

  async function fetchFromRpc(forceRefresh) {
    if (destroyed || rpcFetchInFlight || hasMainSnapshot) return;
    const rpc = findAntumiRpc();
    if (!rpc) return;
    if (rpcBound !== rpc) {
      for (const fn of rpcUnsub) { try { fn(); } catch {} }
      rpcUnsub = [];
      rpcBound = rpc;
      try {
        const u1 = rpc.on("usage.analyticsChanged", () => { if (!hasMainSnapshot) void fetchFromRpc(false); });
        const u2 = rpc.on("usage.changed", () => { if (!hasMainSnapshot) void fetchFromRpc(false); });
        if (typeof u1 === "function") rpcUnsub.push(u1);
        if (typeof u2 === "function") rpcUnsub.push(u2);
      } catch {}
    }
    rpcFetchInFlight = true;
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
      if (forceRefresh) {
        await rpc.call("usage.refresh", { windowKinds: ["session", "weekly"] }).catch(() => null);
      }
      if (destroyed || hasMainSnapshot) return;
      const [history, usageList] = await Promise.all([
        rpc.features.includes("usage-analytics") ? rpc.call("usage.history", { range: 90, timeZone }).catch(() => null) : Promise.resolve(null),
        rpc.call("usage.list", { windowKinds: ["session", "weekly"] }).catch(() => null)
      ]);
      if (destroyed || hasMainSnapshot) return;
      let perModelHistories = [];
      if (history && Array.isArray(history.models) && history.models.length) {
        const topModels = [...history.models]
          .filter((m) => m && m.model)
          .sort((a, b) => ((b.input || 0) + (b.output || 0)) - ((a.input || 0) + (a.output || 0)))
          .slice(0, 6);
        perModelHistories = await Promise.all(topModels.map((m) =>
          rpc.call("usage.history", { range: 90, timeZone, agent: m.agent, model: m.model })
            .then((h) => ({ model: m.model, agent: m.agent, days: h?.days || [] }))
            .catch(() => null)
        ));
      }
      if (!destroyed && !hasMainSnapshot && (history || usageList)) {
        snapshot = buildSnapshotFromRpc(history, usageList, perModelHistories.filter(Boolean));
      }
    } finally {
      rpcFetchInFlight = false;
      if (!destroyed && !hasMainSnapshot) {
        refreshing = false;
        renderAllCards();
      }
    }
  }

  function ensureTooltip() {
    if (tooltipEl && tooltipEl.isConnected) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.className = "atb-tooltip";
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function showTooltip(html, clientX, clientY) {
    const tt = ensureTooltip();
    tt.classList.toggle("is-light", !isDarkTheme());
    tt.innerHTML = html;
    tt.style.display = "block";
    const rect = tt.getBoundingClientRect();
    const x = clamp(clientX + 12, 8, Math.max(8, window.innerWidth - rect.width - 8));
    const y = clamp(clientY - rect.height - 10, 8, Math.max(8, window.innerHeight - rect.height - 8));
    tt.style.left = `${x}px`;
    tt.style.top = `${y}px`;
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.style.display = "none";
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function smoothPath(pts) {
    if (!pts.length) return "";
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = Math.min(Math.max(p1.y + (p2.y - p0.y) / 6, Math.min(p1.y, p2.y) - 6), Math.max(p1.y, p2.y) + 6);
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = Math.min(Math.max(p2.y - (p3.y - p1.y) / 6, Math.min(p1.y, p2.y) - 6), Math.max(p1.y, p2.y) + 6);
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderStackedChart(vm, card) {
    const wrap = document.createElement("div");
    wrap.className = "atb-chart-wrap";
    const W = 620, H = 162;
    const padL = 36, padR = 8, padT = 10, padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const days = vm.seriesDays;
    const n = Math.max(1, days.length);
    const yMax = vm.yMax;
    const slotW = plotW / n;
    const barW = Math.max(2, Math.min(18, slotW * 0.68));
    const svgNS = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs) => {
      const el = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
      return el;
    };

    const svg = mk("svg", { class: "atb-chart-svg", viewBox: `0 0 ${W} ${H}` });
    const defs = mk("defs");
    const gradId = `atbGrad_${Math.random().toString(36).slice(2, 8)}`;
    const lg = mk("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
    lg.append(
      mk("stop", { offset: "0%", "stop-color": "#60a5fa", "stop-opacity": "0.24" }),
      mk("stop", { offset: "100%", "stop-color": "#60a5fa", "stop-opacity": "0.01" })
    );
    defs.appendChild(lg);
    svg.appendChild(defs);

    const ticks = [1, 0.75, 0.5, 0.25, 0];
    for (const t of ticks) {
      const y = padT + plotH * (1 - t);
      svg.appendChild(mk("line", { class: "atb-chart-grid", x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1) }));
      const txt = mk("text", { class: "atb-chart-axis", x: padL - 5, y: (y + 3.5).toFixed(1), "text-anchor": "end" });
      txt.textContent = t === 0 ? "0" : formatTokens(yMax * t);
      svg.appendChild(txt);
    }

    const points = [];
    const barLayer = mk("g");
    const hitLayer = mk("g");
    const labelCount = Math.min(8, n);
    const labelStep = n <= labelCount ? 1 : (n - 1) / (labelCount - 1);
    const labelIndices = new Set();
    for (let k = 0; k < labelCount; k++) labelIndices.add(Math.round(k * labelStep));
    labelIndices.add(n - 1);

    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const cx = padL + (i + 0.5) * slotW;
      const bx = cx - barW / 2;
      let accH = 0;
      for (const seg of d.segments) {
        const sh = (seg.tokens / yMax) * plotH;
        if (sh < 0.3) continue;
        const y = padT + plotH - accH - sh;
        const rect = mk("rect", {
          class: `atb-chart-bar${hoveredModel && hoveredModel !== seg.model ? " is-dim" : ""}`,
          "data-model": seg.model,
          x: bx.toFixed(1),
          y: y.toFixed(1),
          width: barW.toFixed(1),
          height: Math.max(0.8, sh).toFixed(1),
          rx: barW >= 6 ? "1.5" : "0.6",
          fill: seg.color
        });
        barLayer.appendChild(rect);
        accH += sh;
      }
      const py = padT + plotH - Math.min(plotH, (d.total / yMax) * plotH);
      points.push({ x: cx, y: py, day: d });

      if (labelIndices.has(i)) {
        const anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
        const lbl = mk("text", { class: "atb-chart-axis", x: cx.toFixed(1), y: (H - 4).toFixed(1), "text-anchor": anchor });
        lbl.textContent = d.label;
        svg.appendChild(lbl);
      }

      const hit = mk("rect", {
        class: "atb-chart-hit",
        x: (padL + i * slotW).toFixed(1),
        y: padT,
        width: slotW.toFixed(1),
        height: plotH
      });
      const onHover = (ev) => {
        const cachePct = d.input > 0 ? Math.round((d.cacheRead / d.input) * 100) : 0;
        const topSegs = d.segments.slice(0, 5).map((s) =>
          `<div class="atb-tt-row"><span class="atb-tt-m"><span class="atb-dot" style="background:${s.color}"></span>${escapeHtml(s.model)}</span><span>${formatTokens(s.tokens)}</span></div>`
        ).join("");
        const more = d.segments.length > 5 ? `<div class="atb-tt-sub" style="margin:3px 0 0">其余 ${d.segments.length - 5} 个模型…</div>` : "";
        showTooltip(
          `<div class="atb-tt-head"><span>${d.day}</span><span>${formatTokens(d.total)}</span></div>` +
          `<div class="atb-tt-sub">${formatTokens(d.input)} 入 · ${formatTokens(d.output)} 出 · ${cachePct}% 缓存 · ${formatCount(d.requests)} 次</div>` +
          (topSegs || `<div class="atb-tt-sub" style="margin:0">当日无用量</div>`) + more,
          ev.clientX, ev.clientY
        );
      };
      hit.addEventListener("pointerenter", onHover);
      hit.addEventListener("pointermove", onHover);
      hit.addEventListener("pointerleave", hideTooltip);
      hitLayer.appendChild(hit);
    }

    if (points.length >= 2) {
      const lineD = smoothPath(points);
      const baseY = (padT + plotH).toFixed(1);
      const areaD = `${lineD} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;
      svg.appendChild(mk("path", { d: areaD, fill: `url(#${gradId})`, "pointer-events": "none" }));
      svg.appendChild(barLayer);
      svg.appendChild(mk("path", { d: lineD, fill: "none", stroke: "#60a5fa", "stroke-width": "1.6", "stroke-linejoin": "round", "pointer-events": "none" }));
      let peak = points[0];
      for (const p of points) if (p.day.total > peak.day.total) peak = p;
      if (peak && peak.day.total > 0) {
        svg.appendChild(mk("circle", { cx: peak.x.toFixed(1), cy: peak.y.toFixed(1), r: "3.3", fill: "#3b82f6", stroke: "#ffffff", "stroke-width": "1.4", "pointer-events": "none" }));
      }
    } else {
      svg.appendChild(barLayer);
    }
    svg.appendChild(hitLayer);
    wrap.appendChild(svg);
    card._barLayer = barLayer;
    return wrap;
  }

  function finishRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = null;
    refreshing = false;
  }

  async function requestRefresh() {
    if (refreshing || (!hasMainSnapshot && rpcFetchInFlight)) return;
    refreshing = true;
    renderAllCards();
    if (hasMainSnapshot) {
      refreshTimer = setTimeout(() => {
        finishRefresh();
        renderAllCards();
      }, 5000);
      console.debug(REFRESH_SIGNAL);
      return;
    }
    try { await fetchFromRpc(true); }
    finally {
      if (!destroyed && refreshing) {
        finishRefresh();
        renderAllCards();
      }
    }
  }

  function renderCard(card) {
    ensureStyles();
    const dark = isDarkTheme();
    card.classList.toggle("atb-light", !dark);
    card.innerHTML = "";
    hideTooltip();

    const vm = resolveBoardViewModel(snapshot, uiState, saveUiState);

    const top = document.createElement("div");
    top.className = "atb-top";

    const tabs = document.createElement("div");
    tabs.className = "atb-tabs";
    for (const [id, label] of [["overview", "概览"], ["models", "模型"], ["quotas", "模型配额"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `atb-tab${uiState.tab === id ? " is-active" : ""}`;
      b.textContent = label;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        uiState.tab = id;
        dropdownOpen = false;
        saveUiState(uiState);
        renderAllCards();
      });
      tabs.appendChild(b);
    }
    top.appendChild(tabs);

    if (uiState.tab !== "quotas") {
      const projWrap = document.createElement("div");
      projWrap.className = "atb-proj-wrap";
      const projBtn = document.createElement("button");
      projBtn.type = "button";
      projBtn.className = "atb-proj-btn";
      const lbl = document.createElement("span");
      lbl.className = "atb-proj-label";
      lbl.textContent = uiState.project === "__all__" ? "全部项目" : uiState.project;
      const chev = document.createElement("span");
      chev.textContent = "⌄";
      chev.style.opacity = "0.7";
      projBtn.append(lbl, chev);
      projBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        dropdownOpen = !dropdownOpen;
        renderAllCards();
      });
      projWrap.appendChild(projBtn);

      if (dropdownOpen) {
        const menu = document.createElement("div");
        menu.className = "atb-proj-menu";
        const addItem = (val, text, hasDot) => {
          const it = document.createElement("button");
          it.type = "button";
          it.className = `atb-proj-item${uiState.project === val ? " is-active" : ""}`;
          if (hasDot) {
            const dot = document.createElement("span");
            dot.className = "atb-proj-dot";
            it.appendChild(dot);
          }
          const sp = document.createElement("span");
          sp.className = "atb-proj-name";
          sp.textContent = text;
          it.appendChild(sp);
          it.addEventListener("click", (e) => {
            e.stopPropagation();
            uiState.project = val;
            dropdownOpen = false;
            saveUiState(uiState);
            renderAllCards();
          });
          menu.appendChild(it);
        };
        addItem("__all__", "全部项目", false);
        for (const p of vm.projectList) {
          addItem(p.name, `${p.name} (${formatTokens(p.total)})`, p.name === uiState.project);
        }
        projWrap.appendChild(menu);
      }
      top.appendChild(projWrap);

      const ranges = document.createElement("div");
      ranges.className = "atb-ranges";
      for (const [id, label] of [["all", "全部"], ["30d", "30 天"], ["7d", "7 天"]]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `atb-range${uiState.range === id ? " is-active" : ""}`;
        b.textContent = label;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          uiState.range = id;
          dropdownOpen = false;
          saveUiState(uiState);
          renderAllCards();
        });
        ranges.appendChild(b);
      }
      top.appendChild(ranges);
    }

    card.appendChild(top);

    const body = document.createElement("div");
    body.className = "atb-body";

    if (uiState.tab === "overview") {
      const grid = document.createElement("div");
      grid.className = "atb-kpi-grid";
      const tokenSub = vm.kpis.subTokens > 0
        ? `主会话 ${vm.kpis.mainPct}% · 子代理 ${vm.kpis.subPct}%`
        : `${formatTokens(vm.kpis.totalInput)} 入 · ${formatTokens(vm.kpis.totalOutput)} 出`;
      const kpis = [
        { label: "会话数", val: formatCount(vm.kpis.sessions) },
        { label: "消息数", val: formatCount(vm.kpis.messages) },
        { label: "Token 总量", val: formatTokens(vm.kpis.totalTokens), sub: tokenSub },
        { label: "活跃天数", val: formatCount(vm.kpis.activeDays) },
        { label: "缓存命中率", val: `${vm.kpis.cacheHitRate.toFixed(1)}%`, sub: "仅本地" },
        { label: "最常用模型", val: vm.kpis.topModel, isModel: true, title: vm.kpis.topModel }
      ];
      for (const k of kpis) {
        const box = document.createElement("div");
        box.className = "atb-kpi";
        const lb = document.createElement("div");
        lb.className = "atb-kpi-label";
        lb.textContent = k.label;
        const val = document.createElement("div");
        val.className = `atb-kpi-val${k.isModel ? " is-model" : ""}`;
        val.textContent = k.val;
        if (k.title) val.title = k.title;
        box.append(lb, val);
        if (k.sub) {
          const sub = document.createElement("div");
          sub.className = "atb-kpi-sub";
          sub.textContent = k.sub;
          box.appendChild(sub);
        }
        grid.appendChild(box);
      }
      body.appendChild(grid);

      const hmWrap = document.createElement("div");
      hmWrap.className = "atb-hm-wrap";
      const hmGrid = document.createElement("div");
      hmGrid.className = "atb-hm-grid";
      for (const c of vm.heatmap.cells) {
        const cell = document.createElement("div");
        cell.className = "atb-hm-cell";
        cell.dataset.lv = String(c.level);
        const onHm = (ev) => {
          showTooltip(
            `<div class="atb-tt-head"><span>${c.day}</span><span>${formatTokens(c.total)}</span></div>` +
            `<div class="atb-tt-sub" style="margin:0">${c.requests > 0 ? `${formatCount(c.requests)} 次请求` : "当日无记录"}</div>`,
            ev.clientX, ev.clientY
          );
        };
        cell.addEventListener("pointerenter", onHm);
        cell.addEventListener("pointermove", onHm);
        cell.addEventListener("pointerleave", hideTooltip);
        hmGrid.appendChild(cell);
      }
      hmWrap.appendChild(hmGrid);
      body.appendChild(hmWrap);

      const fun = document.createElement("p");
      fun.className = "atb-fun";
      fun.textContent = `你的 Token 用量相当于 ${formatCount(vm.books)} 本《三国演义》。`;
      body.appendChild(fun);

      const foot = document.createElement("div");
      foot.className = "atb-foot";
      foot.innerHTML = `<span>仅统计本机已保存会话（不含云端）</span>`;
      body.appendChild(foot);
    } else if (uiState.tab === "models") {
      body.appendChild(renderStackedChart(vm, card));

      const list = document.createElement("div");
      list.className = "atb-models";
      const limit = uiState.expandedModels ? vm.modelList.length : 6;
      const visible = vm.modelList.slice(0, limit);
      if (!visible.length) {
        const emp = document.createElement("div");
        emp.className = "atb-empty";
        emp.textContent = snapshot ? "当前筛选范围暂无模型用量记录" : "正在读取本机用量统计…";
        list.appendChild(emp);
      } else {
        for (const m of visible) {
          const row = document.createElement("div");
          row.className = "atb-model-row";
          row.innerHTML =
            `<div class="atb-model-left"><span class="atb-dot" style="background:${m.color}"></span><span class="atb-model-name" title="${escapeHtml(m.model)}">${escapeHtml(m.model)}</span></div>` +
            `<div class="atb-model-right"><span class="atb-model-meta">${formatTokens(m.input)} 入 · ${formatTokens(m.output)} 出 · ${m.cachePct}% 缓存</span><span class="atb-model-share">${m.sharePct.toFixed(1)}%</span></div>`;
          row.addEventListener("pointerenter", () => {
            hoveredModel = m.model;
            if (card._barLayer) {
              for (const rect of card._barLayer.children) {
                rect.classList.toggle("is-dim", rect.getAttribute("data-model") !== m.model);
              }
            }
          });
          row.addEventListener("pointerleave", () => {
            hoveredModel = null;
            if (card._barLayer) {
              for (const rect of card._barLayer.children) rect.classList.remove("is-dim");
            }
          });
          list.appendChild(row);
        }
      }
      body.appendChild(list);

      if (vm.modelList.length > 6) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "atb-more-btn";
        moreBtn.textContent = uiState.expandedModels ? "收起模型列表" : `再显示 ${vm.modelList.length - 6} 个`;
        moreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          uiState.expandedModels = !uiState.expandedModels;
          const scrollTop = body.scrollTop;
          renderAllCards();
          card.querySelector(".atb-body").scrollTop = scrollTop;
        });
        body.appendChild(moreBtn);
      }

      const foot = document.createElement("div");
      foot.className = "atb-foot";
      foot.innerHTML = `<span>仅统计本机已保存会话（不含云端）</span>`;
      body.appendChild(foot);
    } else {
      const qHead = document.createElement("div");
      qHead.className = "atb-quota-head";
      const qTitle = document.createElement("span");
      qTitle.className = "atb-quota-title";
      qTitle.textContent = "模型配额池剩余 (Model Quotas)";
      const refBtn = document.createElement("button");
      refBtn.type = "button";
      refBtn.className = "atb-refresh-btn";
      refBtn.textContent = refreshing ? "刷新中…" : "立即刷新遥测与配额";
      refBtn.disabled = refreshing || (!hasMainSnapshot && rpcFetchInFlight);
      refBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        requestRefresh();
      });
      qHead.append(qTitle, refBtn);
      body.appendChild(qHead);

      const nowMs = Date.now();
      const sortedQuotas = [...vm.quotas].sort((a, b) => {
        const wa = a.windowKind === "session" ? 0 : 1;
        const wb = b.windowKind === "session" ? 0 : 1;
        if (wa !== wb) return wa - wb;
        return String(a.agent).localeCompare(String(b.agent));
      });

      if (!sortedQuotas.length) {
        const emp = document.createElement("div");
        emp.className = "atb-empty";
        emp.textContent = snapshot ? "暂无本机配额遥测样本" : "正在加载配额信息…";
        body.appendChild(emp);
      } else {
        const qGrid = document.createElement("div");
        qGrid.className = "atb-quota-grid";
        for (const q of sortedQuotas) {
          const qc = formatQuotaCard(q, nowMs);
          const item = document.createElement("div");
          item.className = "atb-quota-card";
          item.innerHTML =
            `<div class="atb-quota-top"><span class="atb-quota-name" title="${escapeHtml(qc.identity || qc.title)}">${escapeHtml(qc.title)}</span><span class="atb-badge is-${qc.badge.tone}">${qc.badge.text}</span></div>` +
            `<div class="atb-quota-meta"><span class="atb-quota-win">${qc.winLabel}</span><span class="atb-quota-pct">${qc.meta}</span></div>` +
            `<div class="atb-bar"><div class="atb-bar-fill" style="width:${qc.rem}%"></div></div>`;
          qGrid.appendChild(item);
        }
        body.appendChild(qGrid);
      }
    }

    card.appendChild(body);
    const menu = card.querySelector(".atb-proj-menu");
    if (menu) menu.style.setProperty("--menu-space", Math.max(60, card.getBoundingClientRect().bottom - menu.getBoundingClientRect().top - 6) + "px");
  }

  function renderAllCards() {
    for (const c of [...activeCards]) {
      if (!c.isConnected) { activeCards.delete(c); continue; }
      renderCard(c);
    }
  }

  function mountInto(container) {
    if (!container || container.querySelector(":scope > [data-atb-card]")) return;
    const card = document.createElement("section");
    card.className = "atb-card";
    card.dataset.atbCard = "1";
    card.setAttribute("aria-label", "每日 Token 用量统计");
    card.addEventListener("pointerdown", (e) => e.stopPropagation());
    card.addEventListener("click", (e) => e.stopPropagation());

    const tip = container.querySelector(":scope > .chat-draft-tip");
    if (tip) container.insertBefore(card, tip);
    else container.appendChild(card);

    activeCards.add(card);
    renderCard(card);
  }

  function scanDom() {
    ensureStyles();
    for (const c of [...activeCards]) {
      if (!c.isConnected) activeCards.delete(c);
      else c.classList.toggle("atb-light", !isDarkTheme());
    }
    const targets = document.querySelectorAll(".chat-draft-start:not(.discussion-draft-start), .detail-empty:not([role=\"alert\"]) .detail-empty-body, [data-atb-host]");
    targets.forEach(mountInto);
    if (!hasMainSnapshot && !snapshot && activeCards.size && !rpcRetryTimer) void retryRpc();
  }

  let scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      if (destroyed) return;
      try { scanDom(); } catch {}
    });
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      const t = records[i].target;
      if (t?.closest?.("[data-atb-card], .atb-tooltip, [data-aes-widget], .aes-settings-pop")) continue;
      const hosts = ".chat-draft-start, .detail-empty, .detail-empty-body, [data-atb-host]";
      if (records[i].type === "attributes") {
        if (t !== document.documentElement && t !== document.body && !t.matches(hosts)) continue;
      } else if (![...records[i].addedNodes, ...records[i].removedNodes].some(n =>
        n.nodeType === 1 && (n.matches(hosts) || n.matches("[data-atb-card]") || n.querySelector(hosts)))) continue;
      scheduleScan();
      return;
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-theme", "data-color-scheme", "class", "data-atb-host"] });

  const onDocClick = () => {
    if (dropdownOpen) { dropdownOpen = false; renderAllCards(); }
  };
  const onKeyDown = (e) => {
    if (e.key === "Escape" && dropdownOpen) { dropdownOpen = false; renderAllCards(); }
  };
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKeyDown);

  window.__antumiTokenBoardPush = function push(data) {
    if (data && typeof data === "object") {
      snapshot = data;
      hasMainSnapshot = data.source !== "rpc";
      finishRefresh();
      clearTimeout(rpcRetryTimer);
      renderAllCards();
    }
  };
  window.__antumiTokenBoardScan = scanDom;
  window.__antumiTokenBoardDestroy = function destroy() {
    destroyed = true;
    finishRefresh();
    mo.disconnect();
    if (rpcRetryTimer) { clearTimeout(rpcRetryTimer); rpcRetryTimer = null; }
    for (const fn of rpcUnsub) { try { fn(); } catch {} }
    rpcUnsub = [];
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onKeyDown);
    hideTooltip();
    if (tooltipEl) { tooltipEl.remove(); tooltipEl = null; }
    for (const c of [...activeCards]) c.remove();
    activeCards.clear();
    document.getElementById(STYLE_ID)?.remove();
    delete window.__antumiTokenBoardPush;
    delete window.__antumiTokenBoardScan;
    delete window.__antumiTokenBoardDestroy;
  };

  async function retryRpc(delay = 1500) {
    rpcRetryTimer = null;
    if (destroyed || snapshot || !activeCards.size || rpcFetchInFlight) return;
    await fetchFromRpc(false);
    if (!destroyed && !snapshot && activeCards.size && !rpcRetryTimer) {
      rpcRetryTimer = setTimeout(() => retryRpc(Math.min(delay * 2, 30000)), delay);
    }
  }
  scheduleScan();
})(typeof globalThis !== "undefined" ? globalThis : this);
