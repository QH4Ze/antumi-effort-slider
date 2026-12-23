(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiEffortSlider.core;

  if (isNode) {
    module.exports = core;
    return;
  }
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (typeof window.__antumiEffortSliderDestroy === "function") {
    try { window.__antumiEffortSliderDestroy(); } catch {}
  }

  const styles = root.__antumiEffortSlider.styles;
  const dom = root.__antumiEffortSlider.domAdapter;
  const settingsPop = root.__antumiEffortSlider.settingsPopover;
  const widgetMod = root.__antumiEffortSlider.widget;
  const theme = root.__antumiShared.theme;

  const diagLog = [];
  const activeWidgets = new Set();
  const mountedMap = new WeakMap();
  let scanQueued = false;

  function trace(type, data) {
    diagLog.push({ ts: Date.now(), type, ...(data || {}) });
    if (diagLog.length > 200) diagLog.shift();
  }

  function refreshAllWidgets() {
    for (const w of activeWidgets) {
      if (!w.el.isConnected) { w.destroy(); continue; }
      w.refresh();
    }
    scheduleScan();
  }

  const settingsMgr = settingsPop.createSettingsManager({
    onSettingsChange(next) {
      trace("settings", next);
      refreshAllWidgets();
    },
    getWidgetCount: () => activeWidgets.size,
    getRecentLogs: () => diagLog.slice(-60)
  });

  const widgetDeps = {
    getSettings: () => settingsMgr.getSettings(),
    openSettings: (x, y) => settingsMgr.openPopover(x, y),
    trace,
    scheduleScan,
    onRegister: (h) => activeWidgets.add(h),
    onDestroy: (h) => activeWidgets.delete(h)
  };

  function enhanceSegmentedSetting(settingEl) {
    const seg = settingEl.querySelector('.segmented[role="radiogroup"]');
    if (!seg) return;
    const buttons = [...seg.querySelectorAll('button[role="radio"]')];
    if (!buttons.length) return;
    const options = buttons.map((b, i) => ({
      value: b.dataset.value || b.textContent.trim() || String(i),
      label: b.textContent.trim() || String(i),
      description: b.getAttribute("title") || "",
      disabled: b.disabled,
      _btn: b
    }));
    const currentIndex = Math.max(0, buttons.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = seg.getAttribute("aria-disabled") === "true" || buttons.every((b) => b.disabled);
    const modelName = dom.detectCurrentModelLabel(settingEl.closest(".model-route, .menu"));
    const fast = dom.inspectFastSettingRow(settingEl.closest(".model-route-settings")?.querySelector('.model-route-setting[data-tone="fast"]') || null);
    if (fast?.canHideNative && fast.nativeEl) fast.nativeEl.classList.add("aes-hidden-native");
    seg.classList.add("aes-hidden-native");
    settingEl.querySelector(".model-route-setting-icon")?.classList.add("aes-hidden-native");
    const existing = mountedMap.get(settingEl);
    const onSelect = (o) => dom.triggerNativeButton(o._btn);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect });
      return;
    }
    const widget = widgetMod.createSliderWidget({ options, currentIndex, disabled, modelName, fast, variant: "inline", onSelect }, widgetDeps);
    settingEl.appendChild(widget.el);
    mountedMap.set(settingEl, widget);
    trace("mount-route-setting", { count: options.length, modelName, hasFast: !!fast?.available });
  }

  function enhanceChatModelEfforts(effortsEl) {
    const chips = [...effortsEl.querySelectorAll('button.chat-picker-chip[role="menuitemradio"]')];
    if (!chips.length) return;
    const options = chips.map((b, i) => ({
      value: b.dataset.value || b.textContent.trim() || String(i),
      label: b.textContent.trim() || String(i),
      description: b.getAttribute("title") || "",
      disabled: b.disabled,
      _btn: b
    }));
    const currentIndex = Math.max(0, chips.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = chips.every((b) => b.disabled);
    const modelName = dom.detectCurrentModelLabel(effortsEl.closest(".menu"));
    const fast = dom.findSpeedControlNear(effortsEl);
    effortsEl.querySelector(".chat-picker-heading")?.classList.add("aes-hidden-native");
    effortsEl.querySelector(".chat-picker-chips")?.classList.add("aes-hidden-native");
    const existing = mountedMap.get(effortsEl);
    const onSelect = (o) => dom.triggerNativeButton(o._btn);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect });
      return;
    }
    const widget = widgetMod.createSliderWidget({ options, currentIndex, disabled, modelName, fast, variant: "inline", onSelect }, widgetDeps);
    effortsEl.appendChild(widget.el);
    mountedMap.set(effortsEl, widget);
    trace("mount-model-picker-efforts", { count: options.length, modelName, hasFast: !!fast?.available });
  }

  function enhanceStandaloneEffortMenu(menuEl) {
    if (menuEl.querySelector(".model-route-models, .model-route-settings, .chat-picker-efforts")) return;
    const items = [...menuEl.querySelectorAll('button[role="menuitemradio"].chat-picker-item')];
    if (items.length === 0 || items.length > 8) return;
    const heading = menuEl.querySelector(".chat-picker-heading")?.textContent?.trim() || "";
    const ariaLabel = menuEl.getAttribute("aria-label") || "";
    const domOptions = items.map((b, i) => ({
      value: b.dataset.value || b.querySelector(".chat-picker-item-label")?.textContent?.trim() || b.textContent.trim() || String(i),
      label: b.querySelector(".chat-picker-item-label")?.textContent?.trim() || b.textContent.trim() || String(i),
      description: b.querySelector(".chat-picker-item-desc, .menu-item-desc")?.textContent?.trim() || b.getAttribute("title") || "",
      disabled: b.disabled,
      _btn: b
    }));
    if (!/(推理|思考|effort|reasoning)/i.test(`${heading} ${ariaLabel}`) && !core.isEffortOptionList(domOptions)) return;

    const openBtn = document.querySelector('button.chat-picker[aria-expanded="true"]');
    const fiberProps = openBtn ? dom.findChatPickerFiberProps(openBtn) : null;
    const options = fiberProps
      ? fiberProps.options.map((o) => ({ value: String(o.value), label: String(o.label || o.value), description: o.description || "", disabled: !!o.disabled }))
      : domOptions;
    const currentIndex = fiberProps
      ? Math.max(0, options.findIndex((o) => o.value === String(fiberProps.value ?? "")))
      : Math.max(0, items.findIndex((b) => b.getAttribute("aria-checked") === "true"));
    const disabled = fiberProps ? !!fiberProps.disabled : items.every((b) => b.disabled);
    const modelName = dom.detectCurrentModelLabel(null);
    const fast = dom.findSpeedControlNear(openBtn || menuEl);
    const onSelect = fiberProps
      ? (opt) => { try { fiberProps.onChange(opt.value); } catch {} }
      : (opt) => dom.triggerNativeButton(opt._btn);

    menuEl.querySelector(".chat-picker-heading")?.classList.add("aes-hidden-native");
    for (const it of items) it.classList.add("aes-hidden-native");
    const existing = mountedMap.get(menuEl);
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled, modelName, fast, onSelect });
      return;
    }
    const widget = widgetMod.createSliderWidget({ options, currentIndex, disabled, modelName, fast, variant: "standalone", onSelect }, widgetDeps);
    menuEl.appendChild(widget.el);
    mountedMap.set(menuEl, widget);
    trace("mount-standalone-effort-menu", { count: options.length, hasFiber: !!fiberProps, modelName, hasFast: !!fast?.available });
  }

  function enhanceSplitModelMenuFooter(menuEl) {
    const modelsBox = menuEl.querySelector(".model-route-models");
    if (!modelsBox || menuEl.querySelector(".model-route-settings, .chat-picker-efforts")) return;
    const existing = mountedMap.get(modelsBox);
    if (!settingsMgr.getSettings().mountInModelMenu) {
      if (existing) { existing.destroy(); mountedMap.delete(modelsBox); }
      return;
    }
    const openModelBtn = document.querySelector('button.chat-picker[data-kind="route-model"][aria-expanded="true"]');
    const near = dom.findEffortButtonNear(openModelBtn || document.body);
    if (!near?.props?.options?.length) {
      if (existing) { existing.destroy(); mountedMap.delete(modelsBox); }
      return;
    }
    const fp = near.props;
    const options = fp.options.map((o) => ({ value: String(o.value), label: String(o.label || o.value), description: o.description || "", disabled: !!o.disabled }));
    const currentIndex = Math.max(0, options.findIndex((o) => o.value === String(fp.value ?? "")));
    const modelName = dom.detectCurrentModelLabel(menuEl);
    const fast = dom.findSpeedControlNear(openModelBtn || document.body);
    const onSelect = (opt) => { try { fp.onChange(opt.value); } catch {} };
    if (existing && existing.el.isConnected) {
      existing.update({ options, currentIndex, disabled: !!fp.disabled, modelName, fast, onSelect });
      return;
    }
    const widget = widgetMod.createSliderWidget({ options, currentIndex, disabled: !!fp.disabled, modelName, fast, variant: "footer", onSelect }, widgetDeps);
    modelsBox.appendChild(widget.el);
    mountedMap.set(modelsBox, widget);
    trace("mount-model-menu-footer", { count: options.length, modelName, hasFast: !!fast?.available });
  }

  function cleanupLegacySlider() {
    let hadLegacy = false;
    const legacy = window.__ANTUMI_EFFORT_SLIDER_ACTIVE__;
    if (legacy && typeof legacy.destroy === "function") {
      hadLegacy = true;
      try { legacy.destroy(); } catch {}
    }
    const stray = document.querySelectorAll(".aces-section, .aces-set");
    if (stray.length) { hadLegacy = true; stray.forEach((el) => el.remove()); }
    const enhanced = document.querySelectorAll(".aces-enhanced");
    if (enhanced.length) { hadLegacy = true; enhanced.forEach((el) => el.classList.remove("aces-enhanced")); }
    if (hadLegacy) {
      document.querySelectorAll(".chat-picker-suffix").forEach((el) => { if (el.style.color) el.style.color = ""; });
      trace("cleanup-legacy-slider");
    }
  }

  function syncNativeEffortTriggers() {
    const hide = !!settingsMgr.getSettings().mountInModelMenu;
    const html = document.documentElement;
    if (hide) {
      if (html.getAttribute("data-aes-hide-effort-trigger") !== "1") html.setAttribute("data-aes-hide-effort-trigger", "1");
    } else if (html.hasAttribute("data-aes-hide-effort-trigger")) {
      html.removeAttribute("data-aes-hide-effort-trigger");
    }
    document.querySelectorAll("button.chat-picker, button.chat-speed-toggle").forEach((btn) => {
      if (btn.dataset.kind) return;
      if (!dom.isStandaloneEffortButton(btn, dom.findChatPickerFiberProps(btn)) && !dom.isStandaloneSpeedButton(btn, dom.findSpeedPickerFiberProps(btn))) return;
      btn.classList.toggle("aes-hidden-native", hide);
    });
  }

  function syncModelTriggerEffortBadges() {
    const show = !!settingsMgr.getSettings().mountInModelMenu;
    const dark = theme.isDarkTheme();
    document.querySelectorAll('button.chat-picker[data-kind="route-model"]').forEach((modelBtn) => {
      const existing = modelBtn.querySelector(":scope > [data-aes-trigger-effort]");
      if (!show) { if (existing) existing.remove(); return; }
      const near = dom.findSiblingEffortButton(modelBtn);
      const info = near ? dom.readEffortTriggerInfo(near.button, near.props) : null;
      const valueEl = modelBtn.querySelector(".chat-picker-value");
      if (!info || !valueEl) { if (existing) existing.remove(); return; }
      const badge = existing || document.createElement("span");
      if (!existing) {
        badge.className = "aes-trigger-effort";
        badge.dataset.aesTriggerEffort = "1";
      }
      if (badge.classList.contains("aes-dark") !== dark) badge.classList.toggle("aes-dark", dark);
      if (badge.dataset.tier !== info.tier) badge.dataset.tier = info.tier;
      if (badge.textContent !== info.label) badge.textContent = info.label;
      if (badge.parentNode !== modelBtn || badge.previousElementSibling !== valueEl) {
        modelBtn.insertBefore(badge, valueEl.nextSibling);
      }
    });
  }

  function bindModelPane(widget) {
    const rootEl = widget.el;
    const box = rootEl.closest(".model-route-models") || rootEl.closest(".chat-picker-efforts")?.closest(".menu");
    const list = box?.querySelector(":scope > .chat-picker-scroll");
    if (!list || box.closest(".model-route") || !settingsMgr.getSettings().mountInModelMenu) {
      widget.releasePane?.();
      return;
    }
    const name = dom.detectCurrentModelLabel(box) || "当前模型";
    if (widget.modelList !== list) {
      widget.releasePane?.();
      const readout = rootEl.querySelector(".aes-readout");
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "aes-model-toggle";
      const label = document.createElement("span");
      label.className = "aes-model-name";
      readout.replaceWith(toggle);
      toggle.append(readout, label);
      function showModels(open) {
        box.dataset.aesPane = open ? "models" : "effort";
        toggle.setAttribute("aria-expanded", String(open));
        if (open) {
          const item = list.querySelector('[aria-checked="true"]') || list.querySelector("button");
          (item || box.querySelector("input"))?.focus({ preventScroll: true });
          item?.scrollIntoView({ block: "nearest" });
        } else {
          toggle.focus({ preventScroll: true });
        }
      }
      toggle.onclick = () => showModels(true);
      const key = (ev) => {
        if (box.dataset.aesPane !== "models" || ev.isComposing || ev.key !== "Escape") return;
        ev.preventDefault();
        ev.stopPropagation();
        showModels(false);
      };
      box.addEventListener("keydown", key, true);
      widget.modelList = list;
      widget.releasePane = () => {
        box.removeEventListener("keydown", key, true);
        delete box.dataset.aesPane;
        toggle.replaceWith(readout);
        widget.modelList = widget.releasePane = null;
      };
      box.dataset.aesPane = "effort";
      if (box.contains(document.activeElement) && !rootEl.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    }
    const label = rootEl.querySelector(".aes-model-name");
    if (label.textContent !== name) {
      label.textContent = name;
      label.parentNode.setAttribute("aria-label", "切换模型：" + name);
    }
  }

  function refreshMetrics() {
    document.querySelectorAll(".chat-view[data-conversation-id] .chat-input-card .chat-options").forEach((bar) => {
      let f = dom.getReactFiber(bar);
      let top = f;
      while (top?.return) top = top.return;
      if (top?.alternate && top.stateNode?.current === top.alternate) f = f.alternate;
      while (f && f.type?.name !== "ConversationChat") f = f.return;
      const spacer = bar.querySelector(":scope > .chat-dock-spacer");
      let strip = bar.querySelector(":scope > .aes-metrics");
      if (!f || !spacer) { strip?.remove(); return; }
      let turn;
      for (let h = f.memoizedState; h && !turn; h = h.next) {
        const items = h.memoizedState?.[0];
        if (Array.isArray(items)) turn = items.findLast((i) => i?.kind === "turn");
      }
      const { speed, cache } = core.chatMetrics(turn);
      if (!strip) {
        strip = document.createElement("div");
        strip.className = "aes-metrics";
        strip.style.cssText = "display:flex;align-items:center;min-width:0;flex-wrap:wrap;white-space:nowrap;gap:2px 6px;margin-inline-start:4px;font:inherit";
        strip.innerHTML = "<span></span><span></span>";
      }
      if (spacer.previousElementSibling !== strip) spacer.before(strip);
      const [rate, hit] = strip.children;
      const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
      set(rate, `${speed} tok/s`);
      rate.title = "最近一轮输出 Token ÷ 整轮耗时（含工具等待）";
      set(hit, `·  缓存 ${cache}`);
      hit.title = "最近一轮缓存读取量 ÷ 输入量";
    });
  }
  const metricsTimer = setInterval(refreshMetrics, 1000);

  function scanDom() {
    cleanupLegacySlider();
    styles.ensureStyles();
    syncNativeEffortTriggers();
    syncModelTriggerEffortBadges();
    for (const w of [...activeWidgets]) {
      if (!w.el.isConnected) w.destroy();
    }
    document.querySelectorAll(".model-route-settings .model-route-setting").forEach((el) => {
      if (el.querySelector('[id$="-effort"], [aria-label*="推理"], [aria-label*="effort" i], [title*="推理"], [title*="effort" i]')) {
        enhanceSegmentedSetting(el);
      }
    });
    document.querySelectorAll(".chat-picker-efforts").forEach(enhanceChatModelEfforts);
    document.querySelectorAll('div.menu[role="menu"]').forEach((menu) => {
      enhanceStandaloneEffortMenu(menu);
      enhanceSplitModelMenuFooter(menu);
    });
    activeWidgets.forEach(bindModelPane);
  }

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      try { scanDom(); } catch (err) { trace("scan-error", { msg: String(err) }); }
    });
  }

  function isInternalMutation(m) {
    const t = m.target;
    if (!t || t.nodeType !== 1) return false;
    return !!(t.closest("[data-aes-widget]") || t.closest(".aes-settings-pop") || t.closest("[data-aes-trigger-effort]") || t.closest(".aes-metrics"));
  }

  const mo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      if (!isInternalMutation(records[i])) { scheduleScan(); return; }
    }
  });
  mo.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-checked", "aria-disabled", "aria-label", "aria-pressed", "data-on", "data-theme", "class", "disabled"]
  });

  const onStorage = (e) => {
    if (e.key === core.STORAGE_KEY) { settingsMgr.reload(); refreshAllWidgets(); }
  };
  const onDocPointerDown = (e) => {
    if (!settingsMgr.containsTarget(e.target)) settingsMgr.closePopover();
  };
  function finishModelPick(target) {
    const menu = target.closest(".menu");
    if (!menu || !menu.querySelector(".model-route-models, .chat-picker-efforts, .model-search")) return;
    const trigger = document.querySelector('button.chat-picker[aria-expanded="true"]');
    const scope = trigger?.closest(".chat-input-card, .chat-dock, .chat-view");
    if (!scope) return;

    // Let the native model handler run first; some models already dismiss the menu.
    requestAnimationFrame(() => {
      if (!scope.isConnected || !trigger.isConnected) return;
      if (menu.isConnected && trigger.getAttribute("aria-expanded") === "true") trigger.click();
      requestAnimationFrame(() => {
        if (menu.isConnected || !scope.isConnected) return;
        if (document.activeElement !== document.body && document.activeElement !== trigger) return;
        scope.querySelector('.cm-content.chat-input, textarea.chat-input, .chat-input[contenteditable="true"]')?.focus({ preventScroll: true });
      });
    });
  }
  const modelItem = '.chat-picker-scroll button.chat-picker-item[role="menuitemradio"]:not(:disabled):not([aria-disabled="true"])';
  const onModelClick = (e) => {
    const item = e.target.closest?.(modelItem);
    if (item && !item.closest(".model-route-providers")) finishModelPick(item);
  };
  const onDocKeyDown = (e) => {
    if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 &&
        e.target.matches?.("input.model-search-input") && e.target.value.trim() &&
        e.target.closest(".model-search")?.parentElement.querySelector(modelItem)) {
      finishModelPick(e.target);
    }
    if (e.key === "Escape") settingsMgr.closePopover();
  };

  window.addEventListener("storage", onStorage);
  document.addEventListener("pointerdown", onDocPointerDown, true);
  document.addEventListener("click", onModelClick, true);
  document.addEventListener("keydown", onDocKeyDown, true);

  window.__antumiEffortSliderDestroy = function destroy() {
    clearInterval(metricsTimer);
    document.querySelectorAll(".aes-metrics").forEach((el) => el.remove());
    mo.disconnect();
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("pointerdown", onDocPointerDown, true);
    document.removeEventListener("click", onModelClick, true);
    document.removeEventListener("keydown", onDocKeyDown, true);
    settingsMgr.closePopover();
    for (const w of [...activeWidgets]) w.destroy();
    document.documentElement.removeAttribute("data-aes-hide-effort-trigger");
    document.querySelectorAll("[data-aes-trigger-effort]").forEach((el) => el.remove());
    document.querySelectorAll(".aes-hidden-native").forEach((el) => el.classList.remove("aes-hidden-native"));
    document.getElementById(core.STYLE_ID)?.remove();
    delete window.__antumiEffortSliderDestroy;
    delete window.__antumiEffortSliderScan;
  };
  window.__antumiEffortSliderScan = scanDom;

  cleanupLegacySlider();
  trace("boot", { version: core.VERSION });
  scheduleScan();
})(typeof globalThis !== "undefined" ? globalThis : this);
