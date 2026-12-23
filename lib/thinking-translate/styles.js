(function (root) {
  "use strict";

  const STYLE_ID = "antumi-thinking-translate-style";

  const CSS_TEXT = `
[data-att-hidden="true"] {
  display: none !important;
}

.att-reasoning-bar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding-right: 4px;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--text-3, var(--sub, #94a3b8));
}

.att-reasoning-bar > span:first-child {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.att-reasoning-bar-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  white-space: nowrap;
}

.att-reasoning-action {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--text-muted, var(--sub, #94a3b8));
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
}

.att-reasoning-action:hover {
  color: var(--text, #eef2f7);
  text-decoration: underline;
}

.att-reasoning-error {
  color: var(--danger, #f87171);
}

.att-reasoning-view {
  max-height: 240px;
  overflow: auto;
  color: var(--text-muted, var(--text, #cbd5e1));
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.att-reasoning-bilingual {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.att-reasoning-bilingual-pair {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.att-reasoning-bilingual-pair + .att-reasoning-bilingual-pair {
  padding-top: 8px;
  border-top: 1px dashed var(--border, rgba(148, 163, 184, 0.25));
}

.att-reasoning-bilingual-source {
  color: var(--text-3, var(--sub, #94a3b8));
  font-size: 11.5px;
  line-height: 1.55;
}

.att-reasoning-bilingual-target {
  color: var(--text-muted, var(--text, #e2e8f0));
  font-size: 12px;
  line-height: 1.65;
}

.att-settings-section {
  margin-top: 28px;
}

.att-settings-section .settings-subsection-title {
  margin: 0 0 8px;
  padding: 0 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted, var(--sub, #94a3b8));
  display: flex;
  align-items: center;
  gap: 8px;
}

.att-settings-badge {
  font-size: 10.5px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--fill, rgba(148, 163, 184, 0.12));
  border: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  color: var(--text-3, var(--sub, #94a3b8));
}

.att-settings-card {
  padding: 4px 24px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  border-radius: 12px;
  background: color-mix(in srgb, var(--bg, #101218) 55%, var(--surface, var(--panel, #181b23)));
}

.att-settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 14px 0;
  border-bottom: 1px solid var(--border, rgba(148, 163, 184, 0.14));
}

.att-settings-row:last-child {
  border-bottom: 0;
}

.att-settings-row-text {
  flex: 1;
  min-width: 0;
}

.att-settings-row-label {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text, #eef2f7);
}

.att-settings-row-desc {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-muted, var(--sub, #94a3b8));
}

.att-settings-row-ctrl {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
}

.att-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.22)));
  background: var(--fill, rgba(148, 163, 184, 0.08));
  gap: 2px;
}

.att-seg button {
  border: 0;
  background: transparent;
  color: var(--text-muted, var(--sub, #94a3b8));
  font: inherit;
  font-size: 12px;
  padding: 5px 10px;
  border-radius: calc(var(--radius-sm, 8px) - 2px);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease, color 0.12s ease;
}

.att-seg button:hover {
  color: var(--text, #eef2f7);
}

.att-seg button[aria-checked="true"] {
  background: var(--surface, var(--panel, #1e2430));
  color: var(--text, #eef2f7);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);
}

.att-route-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--fill, rgba(148, 163, 184, 0.1));
  border: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  font-size: 11px;
  color: var(--text-muted, var(--sub, #94a3b8));
}

.att-route-badge[data-missing="true"] {
  color: var(--warning, #f59e0b);
  border-color: color-mix(in srgb, var(--warning, #f59e0b) 40%, var(--border, rgba(148, 163, 184, 0.2)));
}

.att-info-box {
  margin: 12px 0 4px;
  padding: 14px 16px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  border-radius: var(--radius, 10px);
  background: var(--fill, rgba(148, 163, 184, 0.08));
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.att-info-text {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted, var(--sub, #94a3b8));
}

.att-info-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.att-warning-note {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--warning, #f59e0b);
}

.att-diagnose-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.16));
  font-size: 12px;
}

.att-diagnose-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--text-muted, var(--sub, #94a3b8));
}

.att-diagnose-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex: none;
  background: var(--status-done, #22c55e);
}

.att-diagnose-dot[data-ok="false"] {
  background: var(--danger, #f87171);
}

.att-status-toggle {
  min-width: 74px;
  height: 30px;
  padding: 0 12px;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.22)));
  background: var(--fill, rgba(148, 163, 184, 0.08));
  color: var(--text-muted, var(--sub, #94a3b8));
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.att-status-toggle:hover {
  background: var(--fill-2, rgba(148, 163, 184, 0.14));
  color: var(--text, #eef2f7);
}

.att-status-toggle[data-active="true"] {
  border-color: color-mix(in srgb, var(--accent, #6366f1) 55%, var(--border, rgba(148, 163, 184, 0.22)));
  background: var(--accent-bg, rgba(99, 102, 241, 0.16));
  color: var(--accent, #818cf8);
  font-weight: 500;
}

.att-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.22)));
  background: var(--fill, rgba(148, 163, 184, 0.08));
  color: var(--text, #eef2f7);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}

.att-btn:hover:not(:disabled) {
  background: var(--fill-2, rgba(148, 163, 184, 0.16));
}

.att-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.att-btn.is-primary {
  border-color: color-mix(in srgb, var(--accent, #6366f1) 65%, transparent);
  background: var(--accent, #6366f1);
  color: #ffffff;
}

.att-btn.is-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.att-btn.is-sm {
  height: 24px;
  padding: 0 8px;
  font-size: 11px;
}

.att-prompt-editor {
  padding: 12px 0 14px;
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.16));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.att-prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted, var(--sub, #94a3b8));
}

.att-prompt-textarea {
  width: 100%;
  min-height: 76px;
  resize: vertical;
  padding: 8px 10px;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.24)));
  background: var(--surface, var(--panel, #181b23));
  color: var(--text, #eef2f7);
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
}

.att-channel-section {
  padding: 14px 0;
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.16));
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.att-channel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.att-channel-title {
  font-weight: 500;
  color: var(--text, #eef2f7);
}

.att-channel-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.att-channel-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.22)));
  background: var(--fill, rgba(148, 163, 184, 0.08));
  color: var(--text-muted, var(--sub, #94a3b8));
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.att-channel-pill:hover {
  background: var(--fill-2, rgba(148, 163, 184, 0.16));
  color: var(--text, #eef2f7);
}

.att-channel-pill[data-active="true"] {
  border-color: color-mix(in srgb, var(--info, #38bdf8) 60%, var(--border, rgba(148, 163, 184, 0.22)));
  background: color-mix(in srgb, var(--info, #38bdf8) 14%, transparent);
  color: var(--text, #eef2f7);
  font-weight: 500;
}

.att-channel-pill-select {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0;
  cursor: pointer;
}

.att-channel-pill-remove {
  border: 0;
  background: transparent;
  color: var(--text-3, var(--sub, #94a3b8));
  padding: 0 2px;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.att-channel-pill-remove:hover {
  color: var(--danger, #f87171);
}

.att-channel-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
}

@media (max-width: 720px) {
  .att-channel-grid {
    grid-template-columns: 1fr;
  }
}

.att-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.att-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 22px;
}

.att-field-label {
  font-size: 12px;
  color: var(--text-muted, var(--sub, #94a3b8));
}

.att-key-meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--text-3, var(--sub, #94a3b8));
  font-family: var(--mono, ui-monospace, Consolas, monospace);
}

.att-input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.24)));
  background: var(--surface, var(--panel, #181b23));
  color: var(--text, #eef2f7);
  font: inherit;
  font-size: 12.5px;
  min-width: 0;
}

.att-input.is-mono {
  font-family: var(--mono, ui-monospace, Consolas, monospace);
}

.att-inline-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.att-inline-row .att-input {
  flex: 1;
}

.att-model-picks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 104px;
  overflow: auto;
  padding-top: 2px;
}

.att-model-chip {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border-2, var(--border, rgba(148, 163, 184, 0.22)));
  background: var(--fill, rgba(148, 163, 184, 0.08));
  color: var(--text-muted, var(--sub, #94a3b8));
  font-family: var(--mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  cursor: pointer;
}

.att-model-chip:hover,
.att-model-chip[data-active="true"] {
  border-color: color-mix(in srgb, var(--accent, #6366f1) 55%, var(--border, rgba(148, 163, 184, 0.22)));
  color: var(--text, #eef2f7);
  background: var(--accent-bg, rgba(99, 102, 241, 0.16));
}

.att-channel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.att-cache-badge {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--fill, rgba(148, 163, 184, 0.08));
  border: 1px solid var(--border, rgba(148, 163, 184, 0.2));
  font-size: 12px;
  color: var(--text-muted, var(--sub, #94a3b8));
  font-variant-numeric: tabular-nums;
}

.att-feedback {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--status-done, #22c55e);
}

.att-feedback[data-error="true"] {
  color: var(--danger, #f87171);
}

.att-privacy-hint {
  margin: 0;
  font-size: 12px;
  color: var(--text-3, var(--sub, #94a3b8));
}
`;

  function ensureStyle() {
    if (typeof document === "undefined") return;
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      el.textContent = CSS_TEXT;
      (document.head || document.documentElement).appendChild(el);
    }
  }

  function removeStyle() {
    if (typeof document === "undefined") return;
    document.getElementById(STYLE_ID)?.remove();
  }

  const api = { STYLE_ID, CSS_TEXT, ensureStyle, removeStyle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiThinkingTranslate = root.__antumiThinkingTranslate || {};
    root.__antumiThinkingTranslate.styles = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
