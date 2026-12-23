(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiEffortSlider.core;
  const theme = isNode ? require("../shared/theme.js") : root.__antumiShared.theme;

  function createSettingsManager(hooks) {
    let settings = loadSettings();
    let popover = null;

    function loadSettings() {
      try { return core.parseSettings(localStorage.getItem(core.STORAGE_KEY)); }
      catch { return { ...core.DEFAULT_SETTINGS }; }
    }

    function saveSettings(patch) {
      settings = core.parseSettings({ ...settings, ...patch });
      try { localStorage.setItem(core.STORAGE_KEY, JSON.stringify(settings)); } catch {}
      hooks?.onSettingsChange?.(settings);
    }

    function reload() {
      settings = loadSettings();
      return settings;
    }

    function closePopover() {
      if (!popover) return;
      try { if (typeof popover.hidePopover === "function" && popover.matches(":popover-open")) popover.hidePopover(); } catch {}
      popover.remove();
      popover = null;
    }

    function openPopover(clientX, clientY) {
      closePopover();
      const pop = document.createElement("div");
      pop.className = `aes-settings-pop${theme.isDarkTheme() ? "" : " aes-light"}`;
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Antumi Effort Slider 设置");

      const makeSeg = (label, key, items) => {
        const wrap = document.createElement("div");
        wrap.className = "aes-set-row";
        const lb = document.createElement("div");
        lb.className = "aes-set-label";
        lb.textContent = label;
        const seg = document.createElement("div");
        seg.className = "aes-set-seg";
        for (const [val, text] of items) {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = text;
          if (settings[key] === val) b.classList.add("is-on");
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            saveSettings({ [key]: val });
            for (const sib of seg.children) sib.classList.remove("is-on");
            b.classList.add("is-on");
          });
          seg.appendChild(b);
        }
        wrap.append(lb, seg);
        return wrap;
      };

      const makeCheck = (label, key) => {
        const row = document.createElement("label");
        row.className = "aes-set-row-inline";
        const sp = document.createElement("span");
        sp.className = "aes-set-label";
        sp.textContent = label;
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = !!settings[key];
        cb.addEventListener("change", () => saveSettings({ [key]: cb.checked }));
        row.append(sp, cb);
        return row;
      };

      const head = document.createElement("div");
      head.className = "aes-set-head";
      head.innerHTML = `<span>推理滑条设置</span><span class="aes-set-ver">v${core.VERSION}</span>`;

      const actions = document.createElement("div");
      actions.className = "aes-set-actions";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "aes-set-btn";
      copyBtn.textContent = "复制诊断";
      copyBtn.addEventListener("click", () => {
        const payload = JSON.stringify({
          version: core.VERSION,
          settings,
          widgets: hooks?.getWidgetCount?.() || 0,
          recent: hooks?.getRecentLogs?.() || []
        }, null, 2);
        navigator.clipboard?.writeText(payload).then(() => {
          copyBtn.textContent = "已复制";
          setTimeout(() => { copyBtn.textContent = "复制诊断"; }, 1200);
        }).catch(() => {});
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "aes-set-btn";
      resetBtn.textContent = "恢复默认";
      resetBtn.addEventListener("click", () => {
        saveSettings({ ...core.DEFAULT_SETTINGS });
        closePopover();
      });
      actions.append(copyBtn, resetBtn);

      pop.append(
        head,
        makeSeg("皮肤风格", "skinMode", [["auto", "自动"], ["codex", "Codex"], ["claude", "Claude"]]),
        makeSeg("动画强度", "motion", [["full", "完整"], ["fast", "快速"], ["minimal", "简洁"]]),
        makeCheck("显示轨道刻度点", "showTicks"),
        makeCheck("底部显示档位文字", "showLabels"),
        makeCheck("模型菜单底部挂载滑条", "mountInModelMenu"),
        actions
      );
      pop.addEventListener("pointerdown", (e) => e.stopPropagation());
      pop.addEventListener("click", (e) => e.stopPropagation());
      document.body.appendChild(pop);
      try {
        if (typeof pop.showPopover === "function") {
          pop.popover = "manual";
          pop.showPopover();
        }
      } catch {}
      const rect = pop.getBoundingClientRect();
      pop.style.left = `${core.clamp(clientX, 8, Math.max(8, window.innerWidth - rect.width - 8))}px`;
      pop.style.top = `${core.clamp(clientY, 8, Math.max(8, window.innerHeight - rect.height - 8))}px`;
      popover = pop;
    }

    return {
      getSettings: () => settings,
      reload,
      saveSettings,
      openPopover,
      closePopover,
      containsTarget: (t) => !!(popover && popover.contains(t))
    };
  }

  const api = { createSettingsManager };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiEffortSlider = root.__antumiEffortSlider || {};
    root.__antumiEffortSlider.settingsPopover = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
