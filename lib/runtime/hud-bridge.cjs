"use strict";

function resolveWebContents(target) {
  if (!target) return null;
  if (typeof target.isDestroyed === "function" && target.isDestroyed()) return null;
  const wc = target.webContents ? target.webContents : target;
  if (!wc || typeof wc.executeJavaScript !== "function") return null;
  if (typeof wc.isDestroyed === "function" && wc.isDestroyed()) return null;
  return wc;
}

async function execSafe(target, script, fallback = false) {
  const wc = resolveWebContents(target);
  if (!wc) return fallback;
  try {
    return await wc.executeJavaScript(script, true);
  } catch {
    return fallback;
  }
}

async function setDesktopMode(target, enabled) {
  const flag = !!enabled;
  if (Array.isArray(target)) {
    const results = await Promise.all(target.map((t) => setDesktopMode(t, flag)));
    return results.some(Boolean);
  }
  const script = `(function(){window.__antumiDesktopOrbEnabled=${flag};if(typeof window.__antumiAgentHudSetDesktopMode==="function"){window.__antumiAgentHudSetDesktopMode(${flag});return true;}return false;})()`;
  return Boolean(await execSafe(target, script, false));
}

async function openHud(target, open = true) {
  const flag = open !== false;
  const script = `(function(){if(typeof window.__antumiAgentHudOpen!=="function")return false;window.__antumiAgentHudOpen(${flag});return true;})()`;
  return Boolean(await execSafe(target, script, false));
}

async function focusAgent(target, payload = {}) {
  const safePayload = payload && typeof payload === "object" ? payload : {};
  const script = `(function(){const p=${JSON.stringify(safePayload)};if(typeof window.__antumiAgentHudFocus==="function"){window.__antumiAgentHudFocus(p);return true;}if(typeof window.__antumiAgentHudOpen==="function"){window.__antumiAgentHudOpen(p.openDrawer!==false);return true;}return false;})()`;
  return Boolean(await execSafe(target, script, false));
}

async function performAction(target, payload = {}) {
  const wc = resolveWebContents(target);
  if (!wc) return { ok: false, error: "Antumi 主窗口未运行" };
  const safePayload = payload && typeof payload === "object" ? payload : {};
  const script = `(async()=>{if(typeof window.__antumiAgentHudPerformAction!=="function")return {ok:false,error:"协同控制接口尚未加载"};return await window.__antumiAgentHudPerformAction(${JSON.stringify(safePayload)});})()`;
  try {
    const res = await wc.executeJavaScript(script, true);
    return res && typeof res === "object" ? res : { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message ? String(err.message) : "转发控制指令失败" };
  }
}

async function pushSnapshot(target, snapshot) {
  if (!snapshot || typeof snapshot !== "object") return false;
  if (Array.isArray(target)) {
    const results = await Promise.all(target.map((t) => pushSnapshot(t, snapshot)));
    return results.some(Boolean);
  }
  const script = `(function(){const d=${JSON.stringify(snapshot)};window.__antumiAgentHudInitialData=d;if(typeof window.__antumiAgentHudPush==="function"){window.__antumiAgentHudPush(d);return true;}return false;})()`;
  return Boolean(await execSafe(target, script, false));
}

module.exports = {
  resolveWebContents,
  setDesktopMode,
  openHud,
  focusAgent,
  performAction,
  pushSnapshot
};
