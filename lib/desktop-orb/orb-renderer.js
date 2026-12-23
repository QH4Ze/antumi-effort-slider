(function (root) {
  "use strict";

  const api = window.orbApi;
  const shared = root.__antumiShared || {};
  const normAgentKey = shared.agentMeta?.normAgentKey || ((v) => String(v || "").toLowerCase());
  const getAgentVisual = shared.modelIcons?.getAgentVisual || (() => ({ icon: "", color: "#94a3b8", bg: "rgba(148,163,184,.22)" }));
  const stateLabel = shared.collabStatus?.stateLabel || ((s) => s);
  const formatClock = shared.collabStatus?.formatClock || (() => "");
  const toneColor = shared.collabStatus?.toneColor || (() => "#64748b");

  const stage = document.getElementById("stage");
  const orb = document.getElementById("orb");
  const orbDots = document.getElementById("orbDots");
  const orbLabel = document.getElementById("orbLabel");
  const orbBadge = document.getElementById("orbBadge");
  const panelCard = document.getElementById("panelCard");
  const panelLive = document.getElementById("panelLive");
  const panelStat = document.getElementById("panelStat");
  const panelAgents = document.getElementById("panelAgents");
  const panelQuotas = document.getElementById("panelQuotas");
  const panelFilters = document.getElementById("panelFilters");
  const panelList = document.getElementById("panelList");
  const panelToast = document.getElementById("panelToast");
  const btnStyle = document.getElementById("btnStyle");
  const qTip = document.getElementById("qTip");

  let lastPayload = null;
  let filter = "all";
  let hoverExpand = true;
  let curStyle = "orb";
  const expandedIds = new Set();
  const armedCancels = new Map();
  let hoverTimer = null;
  let toastTimer = null;

  function makeAvatarImg(meta, alt) {
    const img = document.createElement("img");
    img.className = "orb-av-img";
    img.src = meta.icon;
    img.alt = alt || "model";
    img.draggable = false;
    return img;
  }

  function buildQuotaMap(quotas) {
    const map = new Map();
    if (!Array.isArray(quotas)) return map;
    for (const q of quotas) {
      if (!q?.agent) continue;
      const k = normAgentKey(q.agent);
      let entry = map.get(k);
      if (!entry) { entry = { session: null, weekly: null }; map.set(k, entry); }
      if (String(q.windowKind || "session").toLowerCase().includes("week")) entry.weekly = q;
      else entry.session = q;
    }
    return map;
  }

  function quotaColor(rem) {
    return rem <= 15 ? "#ef4444" : rem <= 35 ? "#f59e0b" : "#e2e8f0";
  }

  function quotaTooltipText(agentName, qInfo) {
    const lines = [];
    if (qInfo?.session) lines.push(`5 小时限额 · 剩余 ${qInfo.session.remaining}%`);
    if (qInfo?.weekly) lines.push(`每周限额 · 剩余 ${qInfo.weekly.remaining}%`);
    return lines.length ? lines.join("\n") : String(agentName || "Agent");
  }

  function makeQuotaRingSvg(qInfo) {
    if (!qInfo || (!qInfo.session && !qInfo.weekly)) return null;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "av-ring");
    svg.setAttribute("viewBox", "0 0 28 28");
    const r = 12.5;
    const C = 2 * Math.PI * r;
    const track = "rgba(148,163,184,0.28)";
    const mkCircle = (stroke, dash, offset, rot) => {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", "14");
      c.setAttribute("cy", "14");
      c.setAttribute("r", String(r));
      c.setAttribute("fill", "none");
      c.setAttribute("stroke", stroke);
      c.setAttribute("stroke-width", "2.1");
      c.setAttribute("stroke-linecap", "round");
      if (dash) c.setAttribute("stroke-dasharray", dash);
      if (offset != null) c.setAttribute("stroke-dashoffset", String(offset));
      c.setAttribute("transform", `rotate(${rot} 14 14)`);
      return c;
    };
    if (qInfo.session && qInfo.weekly) {
      const half = C * 0.44;
      const gap = C - half;
      const sLen = Math.max(0.5, half * (qInfo.session.remaining / 100));
      const wLen = Math.max(0.5, half * (qInfo.weekly.remaining / 100));
      svg.appendChild(mkCircle(track, `${half.toFixed(2)} ${gap.toFixed(2)}`, 0, 100));
      svg.appendChild(mkCircle(quotaColor(qInfo.session.remaining), `${sLen.toFixed(2)} ${(C - sLen).toFixed(2)}`, 0, 100));
      svg.appendChild(mkCircle(track, `${half.toFixed(2)} ${gap.toFixed(2)}`, 0, -80));
      svg.appendChild(mkCircle(quotaColor(qInfo.weekly.remaining), `${wLen.toFixed(2)} ${(C - wLen).toFixed(2)}`, 0, -80));
    } else {
      const q = qInfo.weekly || qInfo.session;
      const len = Math.max(0.5, C * (q.remaining / 100));
      svg.appendChild(mkCircle(track, null, null, -90));
      svg.appendChild(mkCircle(quotaColor(q.remaining), `${len.toFixed(2)} ${(C - len).toFixed(2)}`, 0, -90));
    }
    return svg;
  }

  function attachQuotaRing(el, agentName, quotaMap, useFloatingTip) {
    const qInfo = quotaMap.get(normAgentKey(agentName));
    const tipText = quotaTooltipText(agentName, qInfo);
    el.title = tipText;
    const ring = makeQuotaRingSvg(qInfo);
    if (ring) el.appendChild(ring);
    if (useFloatingTip && qInfo && (qInfo.session || qInfo.weekly)) {
      el.addEventListener("pointerenter", () => {
        qTip.textContent = tipText;
        qTip.classList.add("is-show");
        const r = el.getBoundingClientRect();
        const tw = qTip.offsetWidth || 150;
        const th = qTip.offsetHeight || 40;
        qTip.style.left = `${Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2))}px`;
        qTip.style.top = `${r.top - th - 8 > 6 ? r.top - th - 8 : r.bottom + 8}px`;
      });
      el.addEventListener("pointerleave", () => qTip.classList.remove("is-show"));
    }
  }

  function showToast(msg) {
    panelToast.textContent = msg;
    panelToast.classList.add("is-show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => panelToast.classList.remove("is-show"), 2200);
  }

  async function runAction(payload, btn) {
    if (!api || typeof api.performAction !== "function") { showToast("控制通道未就绪"); return; }
    if (btn) btn.disabled = true;
    try {
      const res = await api.performAction(payload);
      if (res?.ok) showToast(payload.action === "reply" ? "已发送回复给子 Agent" : "已请求取消任务");
      else showToast(res?.error || "操作失败");
    } catch (err) {
      showToast(`操作失败：${err?.message || "未知错误"}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function applyOrbModeClass(style, orient) {
    curStyle = style === "edge" ? "edge" : "orb";
    orb.classList.remove("is-orb", "is-edge-v", "is-edge-h");
    if (curStyle === "edge") orb.classList.add(orient === "horizontal" ? "is-edge-h" : "is-edge-v");
    else orb.classList.add("is-orb");
    btnStyle.textContent = curStyle === "edge" ? "◉" : "▭";
    btnStyle.title = curStyle === "edge" ? "切换为圆形悬浮球" : "切换为简约边缘条";
  }

  function render(payload) {
    lastPayload = payload;
    const summary = payload?.summary || { tone: "idle", running: 0, awaiting: 0, error: 0, badgeCount: 0, total: 0, agents: [], quotas: [], items: [] };
    hoverExpand = payload?.hoverExpand !== false;
    document.documentElement.classList.toggle("is-light", payload?.dark === false);
    stage.classList.toggle("is-expanded", !!payload?.expanded);
    applyOrbModeClass(payload?.style, payload?.orient);

    orb.dataset.tone = summary.tone || "idle";
    if (payload?.alert) {
      orb.classList.remove("is-flash");
      void orb.offsetWidth;
      orb.classList.add("is-flash");
    }

    const glow = toneColor(summary.tone);
    panelCard.style.setProperty("--glow", glow);
    panelLive.style.background = glow;
    panelLive.style.boxShadow = `0 0 8px ${glow}`;

    const quotaMap = buildQuotaMap(summary.quotas);
    orbDots.innerHTML = "";
    const showAgents = summary.agents.length ? summary.agents.slice(0, curStyle === "edge" ? 4 : 3) : [{ agent: "antigravity" }];
    for (const ag of showAgents) {
      const m = getAgentVisual(ag.agent);
      const av = document.createElement("span");
      av.className = `orb-av-mini${ag.running > 0 ? " is-running" : ""}`;
      av.style.color = m.color;
      av.appendChild(makeAvatarImg(m, ag.agent));
      attachQuotaRing(av, ag.agent, quotaMap, false);
      orbDots.appendChild(av);
    }

    if (curStyle === "edge") orbLabel.textContent = summary.badgeCount > 0 ? String(summary.badgeCount) : (summary.total > 0 ? String(summary.total) : "—");
    else if (summary.error > 0) orbLabel.textContent = `出错 ${summary.error}`;
    else if (summary.awaiting > 0) orbLabel.textContent = `等待 ${summary.awaiting}`;
    else if (summary.running > 0) orbLabel.textContent = `运行 ${summary.running}`;
    else orbLabel.textContent = summary.total > 0 ? `${summary.total} 条` : "空闲";

    if (summary.badgeCount > 0) {
      orbBadge.textContent = summary.badgeCount > 99 ? "99+" : String(summary.badgeCount);
      orbBadge.classList.add("is-show");
    } else {
      orbBadge.classList.remove("is-show");
    }

    const statParts = [];
    if (summary.running > 0) statParts.push(`运行 ${summary.running}`);
    if (summary.awaiting > 0) statParts.push(`等待 ${summary.awaiting}`);
    if (summary.error > 0) statParts.push(`出错 ${summary.error}`);
    panelStat.textContent = statParts.length ? statParts.join(" · ") : `共 ${summary.total} 条协同`;

    panelAgents.innerHTML = "";
    for (const ag of summary.agents.slice(0, 4)) {
      const m = getAgentVisual(ag.agent);
      const av = document.createElement("span");
      av.className = "p-av";
      av.style.color = m.color;
      av.appendChild(makeAvatarImg(m, ag.agent));
      attachQuotaRing(av, ag.agent, quotaMap, true);
      panelAgents.appendChild(av);
    }

    panelQuotas.innerHTML = "";
    if (Array.isArray(summary.quotas) && summary.quotas.length) {
      panelQuotas.style.display = "flex";
      for (const q of summary.quotas) {
        const m = getAgentVisual(q.agent);
        const qColor = q.used >= 90 ? "#ef4444" : q.used >= 70 ? "#f59e0b" : m.color;
        const box = document.createElement("div");
        box.className = "p-q";
        box.innerHTML =
          `<div class="p-q-top"><span><img class="p-q-ico" src="${m.icon}" alt="" />${q.windowKind === "weekly" ? "周" : "会"}</span><span>剩 ${q.remaining}%</span></div>` +
          `<div class="p-q-bar"><div class="p-q-fill" style="width:${q.remaining}%;background:${qColor}"></div></div>`;
        panelQuotas.appendChild(box);
      }
    } else {
      panelQuotas.style.display = "none";
    }

    const allItems = summary.items || [];
    const counts = {
      all: allItems.length,
      pending: allItems.filter((x) => x.status === "running" || x.status === "awaiting" || x.status === "error").length,
      exchange: allItems.filter((x) => x.kind === "exchange").length,
      discussion: allItems.filter((x) => x.kind === "discussion").length,
      error: allItems.filter((x) => x.status === "error").length
    };
    panelFilters.innerHTML = "";
    for (const [id, lbl] of [["all", "全部"], ["pending", "待处理"], ["exchange", "互发"], ["discussion", "讨论"], ["error", "出错"]]) {
      const fb = document.createElement("button");
      fb.type = "button";
      fb.className = `p-filter${filter === id ? " is-active" : ""}`;
      fb.textContent = `${lbl} ${counts[id]}`;
      fb.addEventListener("click", () => { filter = id; render(lastPayload); });
      panelFilters.appendChild(fb);
    }

    const visible = allItems.filter((it) => {
      if (filter === "pending") return it.status === "running" || it.status === "awaiting" || it.status === "error";
      if (filter === "exchange") return it.kind === "exchange";
      if (filter === "discussion") return it.kind === "discussion";
      if (filter === "error") return it.status === "error";
      return true;
    });

    panelList.innerHTML = "";
    if (!visible.length) {
      const emp = document.createElement("div");
      emp.className = "p-empty";
      emp.textContent = "当前筛选下暂无协同消息";
      panelList.appendChild(emp);
      return;
    }

    for (const it of visible) {
      const m = getAgentVisual(it.agent);
      const card = document.createElement("div");
      card.className = `p-item${it.status === "awaiting" ? " is-awaiting" : it.status === "error" ? " is-error" : ""}`;

      const top = document.createElement("div");
      top.className = "p-item-top";
      const who = document.createElement("span");
      who.className = "p-item-who";
      const av = document.createElement("span");
      av.className = "p-av";
      av.style.color = m.color;
      av.appendChild(makeAvatarImg(m, it.agent));
      attachQuotaRing(av, it.agent, quotaMap, true);
      const ttl = document.createElement("span");
      ttl.className = "p-item-title";
      ttl.textContent = it.title;
      who.append(av, ttl);
      const tm = document.createElement("span");
      tm.className = "p-item-time";
      tm.textContent = formatClock(it.ts);
      top.append(who, tm);
      card.appendChild(top);

      if (it.subtitle) {
        const sub = document.createElement("div");
        sub.className = "p-item-sub";
        sub.textContent = it.subtitle;
        card.appendChild(sub);
      }

      const isExp = expandedIds.has(it.id);
      const sum = document.createElement("div");
      sum.className = `p-item-sum${isExp ? " is-expanded" : ""}`;
      sum.textContent = isExp ? (it.fullText || it.summary || "（无内容）") : (it.summary || "（无摘要）");
      card.appendChild(sum);

      const foot = document.createElement("div");
      foot.className = "p-item-foot";
      const st = document.createElement("span");
      st.className = `p-st is-${it.status}`;
      st.textContent = `${it.hasQuestion ? "待回答 · " : ""}${stateLabel(it.status, it.kind === "discussion")}`;
      foot.appendChild(st);

      if ((it.fullText && it.fullText.length > 90) || (it.summary && it.summary.length > 75)) {
        const expBtn = document.createElement("button");
        expBtn.type = "button";
        expBtn.className = "p-link";
        expBtn.textContent = isExp ? "收起" : "原文";
        expBtn.addEventListener("click", () => {
          if (expandedIds.has(it.id)) expandedIds.delete(it.id);
          else expandedIds.add(it.id);
          render(lastPayload);
        });
        foot.appendChild(expBtn);
      }

      const jumpBtn = document.createElement("button");
      jumpBtn.type = "button";
      jumpBtn.className = "p-link";
      jumpBtn.textContent = "↳ 回到会话";
      jumpBtn.addEventListener("click", () => api?.focusMain({ openDrawer: true, highlightId: it.id, navTarget: it.navTarget }));
      foot.appendChild(jumpBtn);

      if (it.canCancel && it.callId && it.parentId) {
        const armed = armedCancels.has(it.callId);
        const cBtn = document.createElement("button");
        cBtn.type = "button";
        cBtn.className = `p-cancel${armed ? " is-armed" : ""}`;
        cBtn.textContent = armed ? "确认取消？" : "取消";
        cBtn.addEventListener("click", () => {
          if (!armedCancels.has(it.callId)) {
            armedCancels.set(it.callId, setTimeout(() => { armedCancels.delete(it.callId); render(lastPayload); }, 3000));
            render(lastPayload);
            return;
          }
          clearTimeout(armedCancels.get(it.callId));
          armedCancels.delete(it.callId);
          void runAction({ action: "cancel", callKind: it.callKind, parentId: it.parentId, callId: it.callId }, cBtn);
        });
        foot.appendChild(cBtn);
      }
      card.appendChild(foot);

      if (it.openQuestion && it.callId && it.parentId) {
        const q = it.openQuestion;
        const qBox = document.createElement("div");
        qBox.className = "p-qbox";
        const qt = document.createElement("div");
        qt.className = "p-qtext";
        qt.textContent = `提问：${q.text}`;
        qBox.appendChild(qt);

        const form = document.createElement("form");
        form.className = "p-qform";
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "p-qinput";
        inp.placeholder = "直接在桌面回复子 Agent…";
        const sBtn = document.createElement("button");
        sBtn.type = "submit";
        sBtn.className = "p-qsend";
        sBtn.textContent = "回复";
        form.append(inp, sBtn);
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          void runAction({ action: "reply", parentId: it.parentId, callId: it.callId, questionId: q.id, answer: inp.value }, sBtn);
        });

        if (Array.isArray(q.options) && q.options.length) {
          const opts = document.createElement("div");
          opts.className = "p-qopts";
          for (const opt of q.options) {
            const ob = document.createElement("button");
            ob.type = "button";
            ob.className = "p-qopt";
            ob.textContent = opt;
            ob.addEventListener("click", () => {
              inp.value = opt;
              void runAction({ action: "reply", parentId: it.parentId, callId: it.callId, questionId: q.id, answer: opt }, sBtn);
            });
            opts.appendChild(ob);
          }
          qBox.appendChild(opts);
        }

        qBox.appendChild(form);
        card.appendChild(qBox);
      }

      panelList.appendChild(card);
    }
  }

  let drag = null;
  orb.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    drag = { startSX: e.screenX, startSY: e.screenY, winX: window.screenX, winY: window.screenY, moved: false };
    orb.setPointerCapture(e.pointerId);
  });

  orb.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.screenX - drag.startSX;
    const dy = e.screenY - drag.startSY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) {
      drag.moved = true;
      orb.classList.add("is-dragging");
    }
    if (drag.moved) api?.move(drag.winX + dx, drag.winY + dy);
  });

  orb.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const moved = drag.moved;
    const fx = drag.winX + (e.screenX - drag.startSX);
    const fy = drag.winY + (e.screenY - drag.startSY);
    drag = null;
    orb.classList.remove("is-dragging");
    try { orb.releasePointerCapture(e.pointerId); } catch {}
    if (moved) api?.dragEnd(fx, fy);
    else api?.setExpanded(true);
  });

  orb.addEventListener("pointerenter", () => {
    if (!hoverExpand || drag) return;
    hoverTimer = setTimeout(() => {
      if (!drag && !stage.classList.contains("is-expanded")) api?.setExpanded(true);
    }, 340);
  });

  orb.addEventListener("pointerleave", () => {
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
  });

  orb.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    api?.showMenu();
  });

  btnStyle.addEventListener("click", () => api?.setStyle(curStyle === "edge" ? "orb" : "edge"));
  document.getElementById("btnCollapse").addEventListener("click", () => api?.setExpanded(false));
  document.getElementById("btnRefresh").addEventListener("click", () => { api?.refresh(); showToast("已刷新协同状态"); });
  document.getElementById("btnOpenMain").addEventListener("click", () => api?.focusMain({ openDrawer: true }));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") api?.setExpanded(false); });

  if (api) {
    api.onData(render);
    api.onMode((m) => {
      stage.classList.toggle("is-expanded", !!m?.expanded);
      if (m?.style) applyOrbModeClass(m.style, m.orient);
    });
    api.ready();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
