(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiEffortSlider.core;

  function getReactFiber(el) {
    if (!el) return null;
    for (const k of Object.keys(el)) {
      if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) return el[k];
    }
    return null;
  }

  function getReactProps(el) {
    if (!el) return null;
    for (const k of Object.keys(el)) {
      if (k.startsWith("__reactProps$")) return el[k];
    }
    return null;
  }

  function triggerNativeButton(btn) {
    if (!btn) return;
    const props = getReactProps(btn);
    if (props && typeof props.onClick === "function") {
      try { props.onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: btn, target: btn }); return; } catch {}
    }
    btn.click();
  }

  function findChatPickerFiberProps(el, maxDepth = 18) {
    let fiber = getReactFiber(el);
    for (let i = 0; i < maxDepth && fiber; i++, fiber = fiber.return) {
      const p = fiber.memoizedProps;
      if (p && Array.isArray(p.options) && typeof p.onChange === "function" && core.isEffortOptionList(p.options)) return p;
    }
    return null;
  }

  function findSpeedPickerFiberProps(el, maxDepth = 18) {
    let fiber = getReactFiber(el);
    for (let i = 0; i < maxDepth && fiber; i++, fiber = fiber.return) {
      const p = fiber.memoizedProps;
      if (p && Array.isArray(p.options) && typeof p.onChange === "function" && core.isSpeedOptionList(p.options)) return p;
    }
    return null;
  }

  function isStandaloneEffortButton(btn, fiberProps) {
    if (!btn || !btn.matches?.("button.chat-picker")) return false;
    return core.isStandaloneEffortTriggerMeta({
      kind: btn.dataset?.kind || "",
      ariaLabel: btn.getAttribute("aria-label") || btn.title || "",
      hasLeadIcon: !!btn.querySelector(".chat-picker-lead-icon"),
      hasEffortFiber: !!fiberProps
    });
  }

  function isStandaloneSpeedButton(btn, fiberProps) {
    if (!btn || btn.id === "mockSpeedToggle") return false;
    const isToggle = !!btn.matches?.("button.chat-speed-toggle");
    if (!isToggle && !btn.matches?.("button.chat-picker")) return false;
    return core.isStandaloneSpeedTriggerMeta({
      kind: btn.dataset?.kind || "",
      ariaLabel: btn.getAttribute("aria-label") || btn.title || "",
      hasLeadIcon: !!btn.querySelector(".chat-picker-lead-icon"),
      isSpeedToggle: isToggle,
      hasSpeedFiber: !!fiberProps
    });
  }

  function findEffortButtonNear(node) {
    const scope = node?.closest?.(".chat-composer, .chat-dock, .chat-options-bar, form, main") || document;
    for (const btn of scope.querySelectorAll("button.chat-picker")) {
      const p = findChatPickerFiberProps(btn);
      if (p) return { button: btn, props: p };
      if (isStandaloneEffortButton(btn, null)) return { button: btn, props: null };
    }
    return null;
  }

  function findSiblingEffortButton(modelBtn) {
    if (!modelBtn) return null;
    let sib = modelBtn.nextElementSibling;
    while (sib) {
      if (sib.matches?.('button.chat-picker[data-kind="route-model"], button.chat-picker[data-kind="route"]')) break;
      if (sib.matches?.("button.chat-picker")) {
        const p = findChatPickerFiberProps(sib);
        if (p || isStandaloneEffortButton(sib, p)) return { button: sib, props: p };
      }
      sib = sib.nextElementSibling;
    }
    const parent = modelBtn.parentElement;
    if (parent) {
      for (const btn of parent.querySelectorAll(":scope > button.chat-picker")) {
        if (btn === modelBtn || btn.dataset.kind) continue;
        const p = findChatPickerFiberProps(btn);
        if (p || isStandaloneEffortButton(btn, p)) return { button: btn, props: p };
      }
    }
    return null;
  }

  function readEffortTriggerInfo(effortBtn, fiberProps) {
    if (!effortBtn && !fiberProps) return null;
    const domVal = effortBtn?.querySelector(".chat-picker-value")?.textContent?.trim() || "";
    const aria = effortBtn?.getAttribute("aria-label") || "";
    const ariaMatch = aria.match(/[：:]\s*(.+)$/);
    const fallback = domVal || (fiberProps?.placeholder ? String(fiberProps.placeholder).trim() : "") || (ariaMatch ? ariaMatch[1].trim() : "");
    return core.resolveTriggerEffortBadge(fiberProps?.options, fiberProps?.value, fallback);
  }

  function inspectFastSettingRow(fastRow) {
    if (!fastRow) return null;
    const sw = fastRow.querySelector('input[type="checkbox"][role="switch"], input[type="checkbox"]');
    if (sw) {
      const label = fastRow.querySelector(".model-route-setting-label")?.textContent?.trim() || "Fast";
      const desc = sw.closest("label")?.getAttribute("title") || sw.getAttribute("title") || "";
      return {
        available: true,
        active: !!sw.checked || fastRow.hasAttribute("data-on"),
        disabled: !!sw.disabled,
        label,
        tooltip: desc ? `${label} · ${desc}` : label,
        canHideNative: true,
        nativeEl: fastRow,
        onToggle: () => { if (!sw.disabled) sw.click(); }
      };
    }
    const seg = fastRow.querySelector('.segmented[role="radiogroup"]');
    if (seg) {
      const btns = [...seg.querySelectorAll('button[role="radio"]')];
      if (btns.length >= 2) {
        const defaultBtn = btns.find((b) => /^(default|standard|标准)$/i.test(b.dataset.value || b.textContent.trim())) || btns[0];
        const fastBtn = btns.find((b) => /(fast|priority|turbo|快速|极速)/i.test(`${b.dataset.value || ""} ${b.textContent}`))
          || btns.find((b) => b !== defaultBtn && !/^(inherit|跟随默认)$/i.test(b.dataset.value || b.textContent.trim()));
        if (fastBtn) {
          const active = fastRow.hasAttribute("data-on") || fastBtn.getAttribute("aria-checked") === "true";
          const label = fastBtn.textContent.trim() || "Fast";
          return {
            available: true,
            active,
            disabled: seg.getAttribute("aria-disabled") === "true" || btns.every((b) => b.disabled),
            label,
            tooltip: label,
            canHideNative: false,
            nativeEl: fastRow,
            onToggle: () => {
              const target = active ? defaultBtn : fastBtn;
              if (target && !target.disabled) triggerNativeButton(target);
            }
          };
        }
      }
    }
    return null;
  }

  function findSpeedControlNear(node) {
    const scope = node?.closest?.(".chat-composer, .chat-dock, .chat-options-bar, form, main") || document;
    const toggleBtn = scope.querySelector("button.chat-speed-toggle");
    if (toggleBtn) {
      return {
        available: true,
        active: toggleBtn.getAttribute("aria-pressed") === "true",
        disabled: !!toggleBtn.disabled,
        label: "Fast",
        tooltip: toggleBtn.getAttribute("data-tooltip") || toggleBtn.getAttribute("aria-label") || toggleBtn.title || "Fast",
        canHideNative: false,
        nativeEl: toggleBtn,
        onToggle: () => { if (!toggleBtn.disabled) triggerNativeButton(toggleBtn); }
      };
    }
    for (const btn of scope.querySelectorAll("button.chat-picker")) {
      const p = findSpeedPickerFiberProps(btn);
      if (!p) continue;
      const fastOpt = p.options.find((o) => /(fast|priority|turbo|快速|极速)/i.test(`${o?.value || ""} ${o?.label || ""}`))
        || p.options.find((o) => o?.value !== "default" && o?.value !== "inherit");
      if (!fastOpt) continue;
      const active = Boolean(p.value && p.value !== "default" && p.value !== "inherit");
      const label = fastOpt.label || "Fast";
      return {
        available: true,
        active,
        disabled: !!p.disabled,
        label,
        tooltip: fastOpt.description ? `${label} · ${fastOpt.description}` : label,
        canHideNative: false,
        nativeEl: btn,
        onToggle: () => { if (!p.disabled) { try { p.onChange(active ? "default" : fastOpt.value); } catch {} } }
      };
    }
    return null;
  }

  function detectCurrentModelLabel(container) {
    if (container) {
      const activeItem = container.querySelector('.model-route-models [role="menuitemradio"][aria-checked="true"] .chat-picker-item-label, .chat-picker-scroll [role="menuitemradio"][aria-checked="true"] .chat-picker-item-label');
      if (activeItem?.textContent?.trim()) return activeItem.textContent.trim();
      const agentName = container.querySelector(".model-route-agent-name");
      if (agentName?.textContent?.trim()) return agentName.textContent.trim();
    }
    const modelBtn = document.querySelector('button.chat-picker[data-kind="route-model"] .chat-picker-value');
    if (modelBtn?.textContent?.trim()) return modelBtn.textContent.trim();
    const routeBtn = document.querySelector('button.chat-picker[data-kind="route"] .chat-picker-value');
    return routeBtn?.textContent?.trim() || "";
  }

  const api = {
    getReactFiber, getReactProps, triggerNativeButton,
    findChatPickerFiberProps, findSpeedPickerFiberProps,
    isStandaloneEffortButton, isStandaloneSpeedButton,
    findEffortButtonNear, findSiblingEffortButton, readEffortTriggerInfo,
    inspectFastSettingRow, findSpeedControlNear, detectCurrentModelLabel
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiEffortSlider = root.__antumiEffortSlider || {};
    root.__antumiEffortSlider.domAdapter = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
