(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiEffortSlider.core;
  const claudeMatrix = isNode ? require("./claude-matrix.js") : root.__antumiEffortSlider.claudeMatrix;
  const theme = isNode ? require("../shared/theme.js") : root.__antumiShared.theme;

  const STARDUST = core.generateStardustSeeds(28);
  const TRACK_PAD = 15;

  function setAttrIfChanged(el, name, val) {
    if (el.getAttribute(name) !== val) el.setAttribute(name, val);
  }

  function createSliderWidget(config, deps) {
    let { options, currentIndex, disabled, modelName, variant, onSelect, fast } = config;
    let split = core.splitEffortOptions(options, currentIndex);
    let lastNonPersistentIndex = split.sliderIndex;
    let fastState = fast || null;
    let localFastActive = !!fastState?.active;
    let pendingFastSync = null;

    const rootEl = document.createElement("div");
    rootEl.className = `aes-section${variant === "inline" ? " aes-inline" : variant === "footer" ? " aes-menu-footer" : ""}`;
    rootEl.tabIndex = -1;
    rootEl.dataset.aesWidget = "1";

    const burstEl = document.createElement("div");
    burstEl.className = "aes-burst";

    const header = document.createElement("div");
    header.className = "aes-header";
    const headerLeft = document.createElement("div");
    headerLeft.className = "aes-header-left";
    const fastBtn = document.createElement("button");
    fastBtn.type = "button";
    fastBtn.className = "aes-fast-btn is-hidden";
    fastBtn.tabIndex = -1;
    fastBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2.2L4.6 13.4c-.35.46-.02 1.1.56 1.1H11l-1.2 7.3c-.1.63.68 1 1.12.52L19.4 10.6c.35-.46.02-1.1-.56-1.1H13l1.32-6.78c.12-.62-.66-1.02-1.12-.52z"/></svg>';
    const title = document.createElement("span");
    title.className = "aes-title";
    title.textContent = "推理等级";
    headerLeft.append(fastBtn, title);

    const readout = document.createElement("span");
    readout.className = "aes-readout";
    const readoutInner = document.createElement("span");
    readoutInner.className = "aes-readout-inner";
    readout.appendChild(readoutInner);
    header.append(headerLeft, readout);

    const trackRow = document.createElement("div");
    trackRow.className = "aes-track-row";
    const trackWrap = document.createElement("div");
    trackWrap.className = "aes-track-wrap";
    trackWrap.setAttribute("role", "slider");
    trackWrap.tabIndex = -1;

    const aura = document.createElement("div");
    aura.className = "aes-aura";
    const track = document.createElement("div");
    track.className = "aes-track";
    const fill = document.createElement("div");
    fill.className = "aes-fill";
    const nebula = document.createElement("div");
    nebula.className = "aes-nebula";
    const shimmer = document.createElement("div");
    shimmer.className = "aes-shimmer";
    const persistentVortex = document.createElement("div");
    persistentVortex.className = "aes-persistent-vortex";
    const dustLayer = document.createElement("div");
    dustLayer.className = "aes-dust-layer";
    for (const s of STARDUST) {
      const dot = document.createElement("span");
      dot.className = `aes-dust ${s.mode === "flow" ? "is-flow" : "is-twinkle"}${s.bright ? " is-bright" : ""}`;
      dot.style.left = s.mode === "flow" ? "0px" : `${(6 + s.x * 86).toFixed(1)}%`;
      dot.style.top = `${(14 + s.y * 72).toFixed(1)}%`;
      dot.style.width = `${s.size.toFixed(1)}px`;
      dot.style.height = `${s.size.toFixed(1)}px`;
      dot.style.setProperty("--d", `${s.dur.toFixed(2)}s`);
      dot.style.setProperty("--dl", `${s.delay.toFixed(2)}s`);
      dot.style.setProperty("--dy", `${s.dy.toFixed(1)}px`);
      dot.style.setProperty("--o", s.opacity.toFixed(2));
      dustLayer.appendChild(dot);
    }
    const canvas = document.createElement("canvas");
    canvas.className = "aes-claude-canvas";
    const claudeEngine = claudeMatrix.createClaudeMatrixEngine(canvas);

    fill.append(nebula, shimmer, persistentVortex, dustLayer, canvas);
    const ticks = document.createElement("div");
    ticks.className = "aes-ticks";
    track.append(fill, ticks);

    const knob = document.createElement("div");
    knob.className = "aes-knob";
    trackWrap.append(aura, track, knob);

    const persistentBtn = document.createElement("button");
    persistentBtn.type = "button";
    persistentBtn.className = "aes-persistent-btn is-hidden";
    persistentBtn.tabIndex = -1;
    persistentBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="aes-inf-base" d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/><path class="aes-inf-flow" d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/></svg>';
    trackRow.append(trackWrap, persistentBtn);

    const labels = document.createElement("div");
    labels.className = "aes-labels";
    rootEl.append(burstEl, header, trackRow, labels);

    let phys = { pos: split.isPersistentActive ? 1 : core.pctFromIndex(split.sliderIndex, split.sliderOptions.length), vel: 0, settled: true };
    let targetPct = phys.pos;
    let physRaf = 0;
    let lastTs = 0;
    let dragging = false;
    let activePointerId = null;
    let dragRect = null;
    let cachedWidth = 0;
    let lastTier = "";
    let pendingSync = null;
    let flipRaf = 0;
    let burstRaf = 0;
    let fastPulseRaf = 0;
    let lastFlowRate = -1;

    const getSettings = () => deps.getSettings();
    const isLocked = () => !!disabled || split.sliderOptions.length <= 1;
    const isFastEnabled = () => !!(fastState?.available && localFastActive);

    function stopPhysics() {
      if (physRaf) { cancelAnimationFrame(physRaf); physRaf = 0; }
      lastTs = 0;
    }

    function syncFlowSpeed(tier) {
      const rate = core.computeFlowSpeedMultiplier(tier, isFastEnabled(), getSettings().motion);
      if (rootEl.dataset.aesFlowRate !== String(rate)) rootEl.dataset.aesFlowRate = String(rate);
      claudeEngine.setSpeed(rate > 0 ? rate : 1);
      if (rate === lastFlowRate) return;
      lastFlowRate = rate;
      if (rate <= 0) return;
      let appliedWaapi = false;
      for (const container of [dustLayer, shimmer, nebula]) {
        if (typeof container.getAnimations === "function") {
          const anims = container.getAnimations({ subtree: true });
          if (anims.length > 0) {
            appliedWaapi = true;
            for (let i = 0; i < anims.length; i++) {
              const mult = container === dustLayer ? rate : Math.min(rate, 2.2);
              try {
                if (typeof anims[i].updatePlaybackRate === "function") anims[i].updatePlaybackRate(mult);
                else anims[i].playbackRate = mult;
              } catch {}
            }
          }
        }
      }
      if (!appliedWaapi) rootEl.style.setProperty("--aes-dur-mul", (1 / rate).toFixed(3));
      else if (rootEl.style.getPropertyValue("--aes-dur-mul") !== "1") rootEl.style.setProperty("--aes-dur-mul", "1");
    }

    function renderGeometry(pct, vel) {
      const settings = getSettings();
      const w = (dragging && dragRect?.width) || cachedWidth || trackWrap.clientWidth || 228;
      const usable = Math.max(1, w - TRACK_PAD * 2);
      const p = core.clamp(pct, 0, 1);
      const cx = TRACK_PAD + p * usable;
      const fillW = split.isPersistentActive && !dragging ? w : core.clamp(cx + TRACK_PAD, TRACK_PAD * 2, w);
      const trackWProp = `${Math.max(120, Math.round(w))}px`;
      if (rootEl.style.getPropertyValue("--aes-track-w") !== trackWProp) rootEl.style.setProperty("--aes-track-w", trackWProp);
      rootEl.style.setProperty("--aes-energy", (split.isPersistentActive ? 1 : p).toFixed(3));
      fill.style.width = `${fillW.toFixed(2)}px`;
      aura.style.width = `${fillW.toFixed(2)}px`;
      const stretch = dragging || settings.motion === "minimal" ? 0 : core.clamp(Math.abs(vel) * 0.024, 0, 0.08);
      knob.style.transform = stretch > 0.001
        ? `translate3d(${cx.toFixed(2)}px,-50%,0) translateX(-50%) scaleX(${(1 + stretch).toFixed(3)}) scaleY(${(1 - stretch * 0.45).toFixed(3)})`
        : `translate3d(${cx.toFixed(2)}px,-50%,0) translateX(-50%)`;
      const tickNodes = ticks.children;
      for (let i = 0; i < tickNodes.length; i++) {
        const tp = tickNodes.length > 1 ? i / (tickNodes.length - 1) : 1;
        tickNodes[i].classList.toggle("is-covered", split.isPersistentActive || tp <= p + 0.04);
      }
    }

    function pumpPhysics(ts) {
      if (!rootEl.isConnected) { physRaf = 0; return; }
      const dt = lastTs ? ts - lastTs : 16;
      lastTs = ts;
      phys = core.motionStep(phys, targetPct, dt, getSettings().motion);
      renderGeometry(phys.pos, phys.vel);
      if (!phys.settled) physRaf = requestAnimationFrame(pumpPhysics);
      else { physRaf = 0; lastTs = 0; }
    }

    function animateTo(pct) {
      targetPct = core.clamp(pct, 0, 1);
      if (getSettings().motion === "minimal") {
        stopPhysics();
        phys = { pos: targetPct, vel: 0, settled: true };
        renderGeometry(phys.pos, 0);
        return;
      }
      if (!physRaf) { lastTs = 0; physRaf = requestAnimationFrame(pumpPhysics); }
    }

    function applyVisualState(animateReadout) {
      const settings = getSettings();
      split = core.splitEffortOptions(options, currentIndex);
      if (!split.isPersistentActive) lastNonPersistentIndex = split.sliderIndex;
      const idx = core.clamp(currentIndex, 0, Math.max(0, options.length - 1));
      const opt = options[idx] || { label: "—", value: "" };
      const skin = core.detectSkinFamily(modelName, settings.skinMode);
      const tier = split.isPersistentActive ? "persistent" : core.classifyEffortTier(opt, split.sliderIndex, split.sliderOptions.length);
      const locked = isLocked();
      const fastOn = isFastEnabled();

      rootEl.classList.toggle("aes-dark", theme.isDarkTheme());
      rootEl.classList.toggle("aes-locked", locked);
      rootEl.classList.toggle("aes-minimal", settings.motion === "minimal");
      rootEl.classList.toggle("aes-skin-codex", skin === "codex");
      rootEl.classList.toggle("aes-skin-claude", skin === "claude");
      rootEl.classList.toggle("aes-persistent-active", split.isPersistentActive);
      rootEl.classList.toggle("aes-fast-active", fastOn);
      if (lastTier !== tier) {
        if (lastTier) rootEl.classList.remove(`aes-tier-${lastTier}`);
        rootEl.classList.add(`aes-tier-${tier}`);
        lastTier = tier;
      }
      setAttrIfChanged(rootEl, "aria-disabled", locked ? "true" : "false");

      const nextLabel = core.formatEffortLabel(opt);
      setAttrIfChanged(trackWrap, "aria-valuemin", "0");
      setAttrIfChanged(trackWrap, "aria-valuemax", String(Math.max(0, split.sliderOptions.length - 1)));
      setAttrIfChanged(trackWrap, "aria-valuenow", String(split.sliderIndex));
      setAttrIfChanged(trackWrap, "aria-valuetext", nextLabel);

      persistentBtn.classList.toggle("is-hidden", !split.persistentOption);
      if (split.persistentOption) {
        const pOpt = split.persistentOption;
        const pLabel = core.formatEffortLabel(pOpt);
        setAttrIfChanged(persistentBtn, "aria-pressed", split.isPersistentActive ? "true" : "false");
        setAttrIfChanged(persistentBtn, "aria-label", pLabel);
        setAttrIfChanged(persistentBtn, "title", pOpt.description ? `${pLabel} · ${pOpt.description}` : pLabel);
        persistentBtn.disabled = !!disabled || !!pOpt.disabled;
      }

      fastBtn.classList.toggle("is-hidden", !fastState?.available);
      if (fastState?.available) {
        const fTip = `${fastState.tooltip || fastState.label || "Fast"}${fastOn ? "（已开启）" : ""}`;
        setAttrIfChanged(fastBtn, "aria-pressed", fastOn ? "true" : "false");
        setAttrIfChanged(fastBtn, "aria-label", fTip);
        setAttrIfChanged(fastBtn, "title", fTip);
        fastBtn.disabled = !!disabled || !!fastState.disabled;
      }

      if (readoutInner.textContent !== nextLabel) {
        readoutInner.textContent = nextLabel;
        if (animateReadout && settings.motion !== "minimal") {
          readoutInner.classList.remove("aes-readout-flip");
          if (flipRaf) cancelAnimationFrame(flipRaf);
          flipRaf = requestAnimationFrame(() => {
            flipRaf = 0;
            if (readoutInner.isConnected) readoutInner.classList.add("aes-readout-flip");
          });
        }
      }

      if (animateReadout && (tier === "high" || tier === "extra" || tier === "persistent") && settings.motion !== "minimal") {
        burstEl.classList.remove("is-fire");
        if (burstRaf) cancelAnimationFrame(burstRaf);
        burstRaf = requestAnimationFrame(() => {
          burstRaf = 0;
          if (burstEl.isConnected) burstEl.classList.add("is-fire");
        });
      }

      syncFlowSpeed(tier);
      claudeEngine.setTier(tier);
      claudeEngine.setPersistent(split.isPersistentActive);
      if (skin === "claude" && settings.motion !== "minimal" && (!locked || split.isPersistentActive || fastOn)) claudeEngine.start();
      else claudeEngine.stop();

      const nextTicksDisplay = settings.showTicks && split.sliderOptions.length > 1 ? "flex" : "none";
      if (ticks.style.display !== nextTicksDisplay) ticks.style.display = nextTicksDisplay;
      labels.classList.toggle("is-hidden", !settings.showLabels || split.sliderOptions.length <= 1);
      for (let i = 0; i < labels.children.length; i++) {
        labels.children[i].classList.toggle("is-active", !split.isPersistentActive && i === split.sliderIndex);
        labels.children[i].disabled = locked || !!split.sliderOptions[i]?.disabled;
      }
    }

    function rebuildOptions() {
      split = core.splitEffortOptions(options, currentIndex);
      ticks.innerHTML = "";
      labels.innerHTML = "";
      split.sliderOptions.forEach((opt) => {
        const tk = document.createElement("span");
        tk.className = "aes-tick";
        ticks.appendChild(tk);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "aes-label-btn";
        btn.tabIndex = -1;
        btn.textContent = core.formatEffortLabel(opt);
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isLocked() && !opt.disabled) commitIndex(opt.rawIndex, true);
        });
        labels.appendChild(btn);
      });
    }

    function selectIndexDuringDrag(nextSliderIdx, eventType) {
      const targetOpt = split.sliderOptions[core.clamp(nextSliderIdx, 0, Math.max(0, split.sliderOptions.length - 1))];
      if (!targetOpt || targetOpt.disabled || targetOpt.rawIndex === currentIndex) return;
      currentIndex = targetOpt.rawIndex;
      pendingSync = { index: currentIndex, expiresAt: performance.now() + 450 };
      applyVisualState(true);
      if (typeof onSelect === "function") {
        deps.trace(eventType, { index: currentIndex, value: options[currentIndex]?.value, label: options[currentIndex]?.label, modelName });
        onSelect(options[currentIndex], currentIndex);
        deps.scheduleScan();
      }
    }

    function commitIndex(nextRawIdx, animate) {
      const safe = core.clamp(nextRawIdx, 0, Math.max(0, options.length - 1));
      if (options[safe]?.disabled) return;
      const changed = safe !== currentIndex;
      currentIndex = safe;
      split = core.splitEffortOptions(options, currentIndex);
      pendingSync = { index: safe, expiresAt: performance.now() + 450 };
      const snapPct = split.isPersistentActive ? 1 : core.pctFromIndex(split.sliderIndex, split.sliderOptions.length);
      if (animate) animateTo(snapPct);
      else {
        stopPhysics();
        phys = { pos: snapPct, vel: 0, settled: true };
        targetPct = snapPct;
        renderGeometry(snapPct, 0);
      }
      applyVisualState(changed);
      if (changed && typeof onSelect === "function") {
        deps.trace("select", { index: safe, value: options[safe]?.value, label: options[safe]?.label, modelName });
        onSelect(options[safe], safe);
        deps.scheduleScan();
      }
    }

    persistentBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!split.persistentOption || disabled || split.persistentOption.disabled) return;
      if (split.isPersistentActive) {
        const target = split.sliderOptions[core.clamp(lastNonPersistentIndex, 0, Math.max(0, split.sliderOptions.length - 1))];
        if (target) commitIndex(target.rawIndex, true);
      } else {
        lastNonPersistentIndex = split.sliderIndex;
        commitIndex(split.persistentOption.rawIndex, true);
      }
    });

    fastBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!fastState?.available || disabled || fastState.disabled) return;
      const nextOn = !localFastActive;
      localFastActive = nextOn;
      pendingFastSync = { active: nextOn, expiresAt: performance.now() + 450 };
      lastFlowRate = -1;
      applyVisualState(false);
      if (nextOn && getSettings().motion !== "minimal") {
        fastBtn.classList.remove("is-pulse");
        if (fastPulseRaf) cancelAnimationFrame(fastPulseRaf);
        fastPulseRaf = requestAnimationFrame(() => {
          fastPulseRaf = 0;
          if (fastBtn.isConnected) fastBtn.classList.add("is-pulse");
        });
      }
      deps.trace("fast-toggle", { active: nextOn, modelName });
      if (typeof fastState.onToggle === "function") fastState.onToggle(nextOn);
    });

    function pctFromEvent(e) {
      const rect = dragRect || trackWrap.getBoundingClientRect();
      return core.clamp((e.clientX - rect.left - TRACK_PAD) / Math.max(1, rect.width - TRACK_PAD * 2), 0, 1);
    }

    function moveDirectlyTo(pct) {
      stopPhysics();
      const p = core.clamp(pct, 0, 1);
      phys = { pos: p, vel: 0, settled: true };
      targetPct = p;
      renderGeometry(p, 0);
    }

    trackWrap.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || isLocked()) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      activePointerId = e.pointerId;
      dragRect = trackWrap.getBoundingClientRect();
      cachedWidth = dragRect.width || cachedWidth;
      rootEl.classList.add("aes-dragging");
      try { trackWrap.setPointerCapture(e.pointerId); } catch {}
      const pct = pctFromEvent(e);
      moveDirectlyTo(pct);
      const next = core.indexFromPct(pct, split.sliderOptions.length);
      if (split.isPersistentActive || next !== split.sliderIndex) selectIndexDuringDrag(next, "select");
    });

    trackWrap.addEventListener("pointermove", (e) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      const pct = pctFromEvent(e);
      moveDirectlyTo(pct);
      const next = core.detentTargetIndex(pct, split.sliderIndex, split.sliderOptions.length);
      if (split.isPersistentActive || next !== split.sliderIndex) selectIndexDuringDrag(next, "drag-switch");
    });

    function endDrag(e) {
      if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      e.stopPropagation();
      dragging = false;
      dragRect = null;
      activePointerId = null;
      rootEl.classList.remove("aes-dragging");
      try { trackWrap.releasePointerCapture(e.pointerId); } catch {}
      pendingSync = { index: currentIndex, expiresAt: performance.now() + 450 };
      animateTo(split.isPersistentActive ? 1 : core.pctFromIndex(split.sliderIndex, split.sliderOptions.length));
    }

    trackWrap.addEventListener("pointerup", endDrag);
    trackWrap.addEventListener("pointercancel", endDrag);
    rootEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      deps.openSettings(e.clientX, e.clientY);
    });
    rootEl.addEventListener("click", (e) => e.stopPropagation());
    rootEl.addEventListener("pointerdown", (e) => { if (e.button === 0) e.stopPropagation(); });

    const ro = new ResizeObserver((entries) => {
      const nw = entries[0]?.contentRect?.width || trackWrap.clientWidth || 0;
      if (nw > 0 && Math.abs(nw - cachedWidth) >= 0.5) {
        cachedWidth = nw;
        if (dragging) dragRect = trackWrap.getBoundingClientRect();
        if (!physRaf) renderGeometry(phys.pos, 0);
      }
    });
    ro.observe(trackWrap);

    rebuildOptions();
    applyVisualState(false);
    requestAnimationFrame(() => {
      cachedWidth = trackWrap.clientWidth || cachedWidth;
      lastFlowRate = -1;
      syncFlowSpeed(lastTier || "medium");
      renderGeometry(phys.pos, 0);
    });

    const handle = {
      el: rootEl,
      update(next) {
        const optsChanged = next.options.length !== options.length ||
          next.options.some((o, i) => o.value !== options[i]?.value || o.label !== options[i]?.label || !!o.disabled !== !!options[i]?.disabled);
        options = next.options;
        disabled = next.disabled;
        modelName = next.modelName;
        fastState = next.fast || null;
        if (next.onSelect) onSelect = next.onSelect;
        if (optsChanged) {
          pendingSync = null;
          currentIndex = core.clamp(next.currentIndex, 0, Math.max(0, options.length - 1));
          rebuildOptions();
          const nextPct = split.isPersistentActive ? 1 : core.pctFromIndex(split.sliderIndex, split.sliderOptions.length);
          stopPhysics();
          phys = { pos: nextPct, vel: 0, settled: true };
          targetPct = nextPct;
        }
        const safeNext = core.clamp(next.currentIndex, 0, Math.max(0, options.length - 1));
        if (pendingSync && (safeNext === pendingSync.index || performance.now() > pendingSync.expiresAt)) pendingSync = null;
        if (!dragging && !pendingSync && safeNext !== currentIndex) {
          currentIndex = safeNext;
          split = core.splitEffortOptions(options, currentIndex);
          animateTo(split.isPersistentActive ? 1 : core.pctFromIndex(split.sliderIndex, split.sliderOptions.length));
        }
        const nextFastActive = !!fastState?.active;
        if (pendingFastSync && (nextFastActive === pendingFastSync.active || performance.now() > pendingFastSync.expiresAt)) pendingFastSync = null;
        if (!pendingFastSync && nextFastActive !== localFastActive) {
          localFastActive = nextFastActive;
          lastFlowRate = -1;
        }
        applyVisualState(false);
        if (optsChanged) renderGeometry(phys.pos, phys.vel);
      },
      refresh() { lastFlowRate = -1; applyVisualState(false); renderGeometry(phys.pos, 0); },
      destroy() {
        stopPhysics();
        if (flipRaf) cancelAnimationFrame(flipRaf);
        if (burstRaf) cancelAnimationFrame(burstRaf);
        if (fastPulseRaf) cancelAnimationFrame(fastPulseRaf);
        claudeEngine.stop();
        ro.disconnect();
        if (rootEl.contains(document.activeElement)) { try { document.activeElement.blur(); } catch {} }
        handle.releasePane?.();
        deps.onDestroy(handle);
        rootEl.remove();
      }
    };
    deps.onRegister(handle);
    return handle;
  }

  const api = { createSliderWidget };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiEffortSlider = root.__antumiEffortSlider || {};
    root.__antumiEffortSlider.widget = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
