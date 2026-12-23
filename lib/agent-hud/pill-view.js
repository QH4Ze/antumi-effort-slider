(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiAgentHud.core;
  const modelIcons = isNode ? require("../shared/model-icons.js") : root.__antumiShared.modelIcons;
  const collabStatus = isNode ? require("../shared/collab-status.js") : root.__antumiShared.collabStatus;

  const { escapeHtml } = collabStatus;

  function positionPill(pill, uiState) {
    const w = pill.offsetWidth || 160;
    const h = pill.offsetHeight || 32;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    if (uiState.pos) {
      pill.style.left = `${core.clamp(uiState.pos.x, 8, maxX)}px`;
      pill.style.top = `${core.clamp(uiState.pos.y, 8, maxY)}px`;
      pill.style.right = "auto";
    } else {
      pill.style.top = "8px";
      pill.style.right = `${Math.min(176, Math.max(12, window.innerWidth - w - 12))}px`;
      pill.style.left = "auto";
    }
  }

  function positionPopover(pill, popover) {
    const r = pill.getBoundingClientRect();
    const above = r.top - 16;
    const below = window.innerHeight - r.bottom - 16;
    popover.style.maxHeight = "";
    const showAbove = popover.offsetHeight > below && above > below;
    popover.style.maxHeight = `${Math.max(0, showAbove ? above : below)}px`;
    const pw = popover.offsetWidth;
    popover.style.left = `${core.clamp(r.right - pw, 8, Math.max(8, window.innerWidth - pw - 8))}px`;
    if (showAbove) {
      popover.style.top = "auto";
      popover.style.bottom = `${Math.max(8, window.innerHeight - r.top + 8)}px`;
    } else {
      popover.style.bottom = "auto";
      popover.style.top = `${Math.min(window.innerHeight - 60, r.bottom + 8)}px`;
    }
  }

  function renderPillView(pill, summary, uiState) {
    pill.dataset.tone = summary.glowTone;
    pill.classList.toggle("is-mini", uiState.mini);
    pill.innerHTML = "";

    const dot = document.createElement("span");
    dot.className = "aah-dot-live";
    pill.appendChild(dot);

    if (uiState.mini) {
      pill.title = `多 Agent 协同 · 运行 ${summary.runningCount} · 等待 ${summary.awaitingCount}`;
      positionPill(pill, uiState);
      return;
    }

    if (summary.agents.length) {
      const avWrap = document.createElement("span");
      avWrap.className = "aah-avatars";
      for (const ag of summary.agents.slice(0, 4)) {
        const av = document.createElement("span");
        av.className = `aah-av${ag.running > 0 ? " is-running" : ""}`;
        av.style.background = ag.bg;
        av.style.color = ag.color;
        const img = document.createElement("img");
        img.className = "aah-av-img";
        img.src = modelIcons.getModelIconUri(ag.agent || ag.label);
        img.alt = ag.label || "";
        img.draggable = false;
        av.appendChild(img);
        av.title = `${ag.label} (${ag.total})`;
        avWrap.appendChild(av);
      }
      pill.appendChild(avWrap);
    }

    const stat = document.createElement("span");
    stat.className = "aah-pill-stat";
    const parts = [];
    if (summary.runningCount > 0) parts.push(`运行 ${summary.runningCount}`);
    if (summary.awaitingCount > 0) parts.push(`等待 ${summary.awaitingCount}`);
    if (summary.errorCount > 0) parts.push(`出错 ${summary.errorCount}`);
    stat.textContent = parts.length ? parts.join(" · ") : (summary.totalCount > 0 ? `协同 ${summary.totalCount}` : "协同空闲");
    pill.appendChild(stat);

    const chev = document.createElement("span");
    chev.className = "aah-pill-chev";
    chev.textContent = uiState.open ? "▾" : "▸";
    pill.appendChild(chev);
    positionPill(pill, uiState);
  }

  function renderPopoverView(popover, summary, onSelectItem) {
    popover.innerHTML = "";
    const head = document.createElement("div");
    head.className = "aah-pop-head";
    head.innerHTML = `<span>多 Agent 协同速览</span><span>${summary.totalCount} 条</span>`;
    popover.appendChild(head);

    if (!summary.recent.length) {
      const emp = document.createElement("div");
      emp.style.padding = "12px 6px";
      emp.style.textAlign = "center";
      emp.style.color = "var(--aah-muted)";
      emp.textContent = "暂无多 Agent 协同记录";
      popover.appendChild(emp);
      return;
    }

    for (const item of summary.recent.slice(0, 4)) {
      const meta = core.getAgentMeta(item.agent);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "aah-pop-item";
      btn.innerHTML =
        `<span class="aah-av" style="background:${meta.bg};color:${meta.color};margin:1px 0 0"><img class="aah-av-img" src="${modelIcons.getModelIconUri(item.agent)}" alt="" draggable="false" /></span>` +
        `<span class="aah-pop-main">` +
        `<span class="aah-pop-top"><span class="aah-pop-title">${escapeHtml(item.title)}</span><span class="aah-status is-${item.status}">${core.stateLabel(item.status, item.kind === "discussion")}</span></span>` +
        `<span class="aah-pop-sub">${escapeHtml(item.summary || item.project)}</span>` +
        `</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        popover.classList.remove("is-open");
        onSelectItem(item);
      });
      popover.appendChild(btn);
    }
  }

  function bindPillInteractions(els, hooks) {
    const { pill, popover, ctxMenu } = els;
    let dragState = null;
    let hoverTimer = null;
    let popoverHideTimer = null;

    const clearHoverTimers = () => {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      if (popoverHideTimer) { clearTimeout(popoverHideTimer); popoverHideTimer = null; }
    };

    pill.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const r = pill.getBoundingClientRect();
      dragState = { startX: e.clientX, startY: e.clientY, origX: r.left, origY: r.top, moved: false };
      pill.setPointerCapture(e.pointerId);
    });

    pill.addEventListener("pointermove", (e) => {
      if (!dragState) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) > 4) {
        dragState.moved = true;
        pill.classList.add("is-dragging");
        popover.classList.remove("is-open");
      }
      if (dragState.moved) hooks.onDragMove({ x: dragState.origX + dx, y: dragState.origY + dy });
    });

    pill.addEventListener("pointerup", (e) => {
      if (!dragState) return;
      const wasMoved = dragState.moved;
      dragState = null;
      pill.classList.remove("is-dragging");
      try { pill.releasePointerCapture(e.pointerId); } catch {}
      if (wasMoved) {
        const r = pill.getBoundingClientRect();
        hooks.onDragEnd({ x: Math.round(r.left), y: Math.round(r.top) });
        return;
      }
      popover.classList.remove("is-open");
      hooks.onToggleDrawer();
    });

    pill.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hooks.onToggleDrawer(); }
    });

    const openPopoverSoon = () => {
      if (popoverHideTimer) { clearTimeout(popoverHideTimer); popoverHideTimer = null; }
      if (hooks.isDrawerOpen() || dragState?.moved) return;
      hoverTimer = setTimeout(() => {
        if (hooks.isDrawerOpen() || dragState?.moved) return;
        hooks.onShowPopover();
        popover.classList.add("is-open");
        positionPopover(pill, popover);
      }, 240);
    };

    const closePopoverSoon = () => {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      popoverHideTimer = setTimeout(() => popover.classList.remove("is-open"), 180);
    };

    pill.addEventListener("pointerenter", openPopoverSoon);
    pill.addEventListener("pointerleave", closePopoverSoon);
    popover.addEventListener("pointerenter", () => {
      if (popoverHideTimer) { clearTimeout(popoverHideTimer); popoverHideTimer = null; }
    });
    popover.addEventListener("pointerleave", closePopoverSoon);

    pill.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      popover.classList.remove("is-open");
      ctxMenu.innerHTML = "";
      const addItem = (label, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.addEventListener("click", (ev) => { ev.stopPropagation(); ctxMenu.classList.remove("is-open"); fn(); });
        ctxMenu.appendChild(b);
      };
      addItem(hooks.isMini() ? "展开 HUD 胶囊" : "折叠为迷你圆点", hooks.onToggleMini);
      addItem("切换桌面悬浮球显示", hooks.onToggleDesktopOrb);
      addItem("重置停靠位置", hooks.onResetPos);
      addItem("立即刷新协同消息", hooks.onRefresh);
      ctxMenu.style.left = `${core.clamp(e.clientX, 8, Math.max(8, window.innerWidth - 156))}px`;
      ctxMenu.style.top = `${core.clamp(e.clientY, 8, Math.max(8, window.innerHeight - 120))}px`;
      ctxMenu.classList.add("is-open");
    });

    return { clearHoverTimers };
  }

  const api = { positionPill, positionPopover, renderPillView, renderPopoverView, bindPillInteractions };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiAgentHud = root.__antumiAgentHud || {};
    root.__antumiAgentHud.pillView = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
