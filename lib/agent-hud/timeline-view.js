(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiAgentHud.core;
  const theme = isNode ? require("../shared/theme.js") : root.__antumiShared.theme;
  const collabStatus = isNode ? require("../shared/collab-status.js") : root.__antumiShared.collabStatus;

  const { escapeHtml } = collabStatus;

  function drawSvgTracks(timelineEl, vm) {
    const svg = timelineEl.querySelector(":scope > svg.aah-svg");
    if (!svg) return;
    const svgNS = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs) => {
      const el = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
      return el;
    };

    const rowEls = [...timelineEl.querySelectorAll(":scope > .aah-row")];
    if (!rowEls.length) { svg.innerHTML = ""; return; }

    const railStep = 18;
    const laneX = (lane) => 14 + lane * railStep;
    const rowY = rowEls.map((el) => el.offsetTop + 18);
    svg.setAttribute("height", String(Math.max(timelineEl.scrollHeight, rowY[rowY.length - 1] + 24)));
    svg.innerHTML = "";

    const dark = theme.isDarkTheme();
    svg.appendChild(mk("line", {
      x1: laneX(0), y1: rowY[0], x2: laneX(0), y2: rowY[rowY.length - 1],
      stroke: dark ? "rgba(148,163,184,0.34)" : "rgba(71,85,105,0.28)",
      "stroke-width": 2, "stroke-linecap": "round"
    }));

    for (const br of vm.branches) {
      const y1 = rowY[br.startRow];
      const y2 = rowY[br.endRow];
      if (y1 == null || y2 == null) continue;
      const x0 = laneX(0);
      const xl = laneX(br.lane);
      const isLive = !br.closed && (br.status === "running" || br.status === "awaiting");

      let d;
      if (br.startRow === br.endRow) {
        d = `M ${x0} ${y1} C ${x0 + 10} ${y1}, ${xl} ${y1 + 4}, ${xl} ${y1 + 14}`;
      } else if (br.closed) {
        const r = Math.min(18, (y2 - y1) / 3);
        d = `M ${x0} ${y1} C ${xl} ${y1}, ${xl} ${y1 + r * 0.4}, ${xl} ${y1 + r} L ${xl} ${y2 - r} C ${xl} ${y2 - r * 0.4}, ${xl} ${y2}, ${x0} ${y2}`;
      } else {
        const r = Math.min(18, Math.max(10, (y2 - y1) / 3));
        d = `M ${x0} ${y1} C ${xl} ${y1}, ${xl} ${y1 + r * 0.4}, ${xl} ${y1 + r} L ${xl} ${y2 + 6}`;
      }

      svg.appendChild(mk("path", {
        d, fill: "none", stroke: br.color || "#38bdf8", "stroke-width": 2, "stroke-linecap": "round",
        "stroke-dasharray": isLive ? "4 4" : "none", opacity: br.status === "cancelled" ? "0.45" : "0.88"
      }));

      if (br.durationMs >= 1000 && y2 - y1 >= 44) {
        const midY = (y1 + y2) / 2;
        const label = core.formatDuration(br.durationMs);
        const bw = Math.max(30, label.length * 6.5 + 10);
        const g = mk("g", {});
        g.appendChild(mk("rect", {
          x: xl - bw / 2, y: midY - 9, width: bw, height: 18, rx: 9,
          fill: dark ? "#141821" : "#ffffff", stroke: br.color || "#38bdf8", "stroke-width": 1.2
        }));
        const tx = mk("text", { x: xl, y: midY + 3.5, "text-anchor": "middle", fill: br.color || "#38bdf8", "font-size": 9.5, "font-weight": 650 });
        tx.textContent = label;
        g.appendChild(tx);
        svg.appendChild(g);
      }
    }
  }

  function renderDrawerView(drawer, ctx) {
    const { uiState, snapshot, activeContext, expandedRows, expandedFolds, armedCancels, highlightId, handlers } = ctx;
    drawer.classList.toggle("is-open", uiState.open);
    if (!uiState.open) return;

    const vm = core.buildTimelineGraph(snapshot, {
      readKeys: uiState.readKeys, scope: uiState.scope, filter: uiState.filter, activeContext, expandedFolds, now: Date.now()
    });
    drawer.innerHTML = "";

    const head = document.createElement("div");
    head.className = "aah-d-head";
    const titleWrap = document.createElement("div");
    titleWrap.className = "aah-d-title-wrap";
    titleWrap.innerHTML = `<div class="aah-d-title">多 Agent 协同时间线</div><div class="aah-d-sub" title="${escapeHtml(vm.activeTitle)}">${escapeHtml(vm.activeTitle)}</div>`;

    const actions = document.createElement("div");
    actions.className = "aah-d-actions";
    const seg = document.createElement("div");
    seg.className = "aah-seg";
    for (const [id, lbl] of [["current", "当前会话"], ["global", "全局"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `aah-seg-btn${vm.scopeUsed === id ? " is-active" : ""}`;
      b.textContent = lbl;
      b.addEventListener("click", (e) => { e.stopPropagation(); handlers.onScopeChange(id); });
      seg.appendChild(b);
    }

    const refBtn = document.createElement("button");
    refBtn.type = "button";
    refBtn.className = "aah-icon-btn";
    refBtn.title = "立即刷新";
    refBtn.textContent = "↻";
    refBtn.addEventListener("click", (e) => { e.stopPropagation(); handlers.onRefresh(); });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "aah-icon-btn";
    closeBtn.title = "关闭时间线";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", (e) => { e.stopPropagation(); handlers.onClose(); });

    actions.append(seg, refBtn, closeBtn);
    head.append(titleWrap, actions);
    drawer.appendChild(head);

    const filters = document.createElement("div");
    filters.className = "aah-filters";
    for (const [id, lbl, count] of [
      ["all", "全部", vm.counts.all],
      ["exchange", "互发", vm.counts.exchange],
      ["discussion", "讨论", vm.counts.discussion],
      ["error", "出错", vm.counts.error]
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `aah-filter${uiState.filter === id ? " is-active" : ""}`;
      b.innerHTML = `<span>${lbl}</span><span class="aah-filter-n">${count}</span>`;
      b.addEventListener("click", (e) => { e.stopPropagation(); handlers.onFilterChange(id); });
      filters.appendChild(b);
    }
    drawer.appendChild(filters);

    const body = document.createElement("div");
    body.className = "aah-body";

    if (!vm.rows.length) {
      const emp = document.createElement("div");
      emp.className = "aah-empty";
      const txt = document.createElement("div");
      txt.textContent = vm.scopeUsed === "current"
        ? "当前会话暂无多 Agent 协同消息"
        : (snapshot?.error ? `读取失败：${snapshot.error}` : "暂无符合条件的多 Agent 协同消息");
      emp.appendChild(txt);
      if (vm.scopeUsed === "current") {
        const sw = document.createElement("button");
        sw.type = "button";
        sw.className = "aah-empty-btn";
        sw.textContent = "切换到全局协同";
        sw.addEventListener("click", () => handlers.onScopeChange("global"));
        emp.appendChild(sw);
      }
      body.appendChild(emp);
      drawer.appendChild(body);
      return;
    }

    const railWidth = 24 + Math.min(vm.lanesCount, 6) * 18;
    const timeline = document.createElement("div");
    timeline.className = "aah-timeline";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "aah-svg");
    timeline.appendChild(svg);

    let highlightEl = null;
    for (const r of vm.rows) {
      const rowEl = document.createElement("div");
      const isHi = !!(highlightId && (r.id === highlightId || r.branchId === highlightId || `disc:${r.discussionId}` === highlightId));
      rowEl.className = `aah-row${isHi ? " is-highlight" : ""}`;
      if (isHi && !highlightEl) highlightEl = rowEl;

      const spacer = document.createElement("div");
      spacer.className = "aah-rail-spacer";
      spacer.style.width = `${railWidth}px`;

      const meta = core.getAgentMeta(r.agent);
      const dot = document.createElement("span");
      dot.className = "aah-node-dot";
      dot.style.left = `${14 + r.lane * 18}px`;
      dot.style.background = meta.color;
      dot.style.color = "#0b0f17";
      dot.textContent = meta.short.slice(0, 2);
      spacer.appendChild(dot);

      if (r.foldBadge && r.foldBadge.branches.length > 0) {
        const fb = document.createElement("button");
        fb.type = "button";
        fb.className = "aah-fold-btn";
        fb.style.left = `${14 + Math.min(vm.lanesCount, core.DEFAULT_MAX_LANES) * 18}px`;
        fb.textContent = `+${r.foldBadge.branches.length}`;
        fb.title = `展开折叠的 ${r.foldBadge.branches.length} 条并行分支`;
        fb.addEventListener("click", (e) => { e.stopPropagation(); handlers.onExpandFold(r.foldBadge.key); });
        spacer.appendChild(fb);
      }

      const card = document.createElement("div");
      card.className = "aah-card";
      if (r.readKey) {
        card.title = "点击标为已读并隐藏";
        card.style.cursor = "pointer";
        card.tabIndex = 0;
        card.addEventListener("click", (e) => {
          if (e.target.closest("button,input,textarea,a,form") || window.getSelection()?.toString()) return;
          e.stopPropagation();
          handlers.onRead(r.readKey);
        });
        card.addEventListener("keydown", (e) => {
          if (e.target !== card || !["Enter", " "].includes(e.key)) return;
          e.preventDefault();
          handlers.onRead(r.readKey);
        });
      }
      const ch = document.createElement("div");
      ch.className = "aah-c-head";
      ch.innerHTML = `<span class="aah-c-title" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}</span><span class="aah-c-time">${escapeHtml(core.formatShortDateClock(r.ts, Date.now()))}</span>`;
      card.appendChild(ch);

      if (r.subtitle) {
        const sub = document.createElement("div");
        sub.className = "aah-c-sub";
        sub.textContent = r.subtitle;
        card.appendChild(sub);
      }

      const isExpanded = expandedRows.has(r.id);
      const textEl = document.createElement("div");
      textEl.className = `aah-c-text${isExpanded ? " is-expanded" : ""}`;
      textEl.textContent = r.text;
      card.appendChild(textEl);

      const metaBar = document.createElement("div");
      metaBar.className = "aah-c-meta";
      const st = document.createElement("span");
      st.className = `aah-status is-${r.status}`;
      const durSuffix = r.durationMs >= 1000 && r.subKind !== "user" && r.subKind !== "assistant" ? ` · ${core.formatDuration(r.durationMs)}` : "";
      st.textContent = `${core.stateLabel(r.status, r.kind === "discussion")}${durSuffix}`;
      metaBar.appendChild(st);

      if (String(r.text || "").length > 90 || String(r.text || "").includes("\n")) {
        const expBtn = document.createElement("button");
        expBtn.type = "button";
        expBtn.className = "aah-link-btn";
        expBtn.textContent = isExpanded ? "收起" : "展开原文";
        expBtn.addEventListener("click", (e) => { e.stopPropagation(); handlers.onToggleExpandRow(r.id); });
        metaBar.appendChild(expBtn);
      }

      if (r.navTarget && (r.navTarget.conversationId || r.navTarget.discussionId || r.navTarget.taskId || r.navTarget.parentId)) {
        const navBtn = document.createElement("button");
        navBtn.type = "button";
        navBtn.className = "aah-link-btn";
        navBtn.textContent = r.navTarget.discussionId ? "↳ 查看讨论" : r.navTarget.taskId ? "↳ 查看任务" : "↳ 查看会话";
        navBtn.addEventListener("click", (e) => { e.stopPropagation(); handlers.onNavigate(r.navTarget); });
        metaBar.appendChild(navBtn);
      }

      if (r.canCancel && r.callId && r.parentId) {
        const armed = armedCancels.has(r.callId);
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = `aah-cancel-btn${armed ? " is-armed" : ""}`;
        cancelBtn.textContent = armed ? "确认取消？" : "取消";
        cancelBtn.addEventListener("click", (e) => { e.stopPropagation(); handlers.onCancelClick(r, cancelBtn); });
        metaBar.appendChild(cancelBtn);
      }

      card.appendChild(metaBar);

      if (r.openQuestions && r.openQuestions.length > 0 && r.subKind === "dispatch") {
        const q = r.openQuestions[0];
        const qBox = document.createElement("div");
        qBox.className = "aah-q-box";
        const qt = document.createElement("div");
        qt.className = "aah-q-text";
        qt.textContent = `提问：${q.text}`;
        qBox.appendChild(qt);

        const form = document.createElement("form");
        form.className = "aah-q-form";
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "aah-q-input";
        inp.placeholder = "输入回复内容并提交…";
        const sendBtn = document.createElement("button");
        sendBtn.type = "submit";
        sendBtn.className = "aah-q-send";
        sendBtn.textContent = "回复";
        form.append(inp, sendBtn);
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          e.stopPropagation();
          handlers.onReplySubmit(r, q, inp.value, sendBtn);
        });

        if (Array.isArray(q.options) && q.options.length > 0) {
          const optsEl = document.createElement("div");
          optsEl.className = "aah-q-opts";
          for (const opt of q.options) {
            const ob = document.createElement("button");
            ob.type = "button";
            ob.className = "aah-q-opt";
            ob.textContent = opt;
            ob.addEventListener("click", (e) => {
              e.stopPropagation();
              inp.value = opt;
              handlers.onReplySubmit(r, q, opt, sendBtn);
            });
            optsEl.appendChild(ob);
          }
          qBox.appendChild(optsEl);
        }

        qBox.appendChild(form);
        card.appendChild(qBox);
      }

      rowEl.append(spacer, card);
      timeline.appendChild(rowEl);
    }

    body.appendChild(timeline);
    drawer.appendChild(body);

    requestAnimationFrame(() => {
      drawSvgTracks(timeline, vm);
      if (highlightEl) {
        highlightEl.scrollIntoView({ behavior: "smooth", block: "center" });
        handlers.onHighlightConsumed();
      }
    });
  }

  const api = { drawSvgTracks, renderDrawerView };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiAgentHud = root.__antumiAgentHud || {};
    root.__antumiAgentHud.timelineView = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
