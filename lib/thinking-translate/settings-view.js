(function (root) {
  "use strict";

  const isNode = typeof module !== "undefined" && !!module.exports && typeof require === "function";
  const core = isNode ? require("./core.js") : root.__antumiThinkingTranslate.core;

  const OWN_ATTR = "data-att-own";
  const SECTION_ATTR = "data-att-settings-section";

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "className") node.className = v;
        else if (k === "textContent") node.textContent = String(v);
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, String(v));
      }
    }
    if (children !== undefined) {
      const list = Array.isArray(children) ? children : [children];
      for (const child of list) {
        if (child === null || child === undefined || child === false) continue;
        node.append(typeof child === "string" ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function findSettingsHost() {
    if (typeof document === "undefined") return null;
    const explicit = document.querySelector("[data-att-settings-host='true']");
    if (explicit) return explicit;
    const convSection = document.querySelector('section[aria-labelledby="settings-conversation"]');
    if (convSection) return convSection;
    for (const sec of document.querySelectorAll(".settings-inner section, main section")) {
      const h2 = sec.querySelector("header.settings-section-header h2");
      if (h2 && /^(会话|Conversations)$/i.test(h2.textContent.trim())) return sec;
    }
    return null;
  }

  function hasNativeSettingsSection(host) {
    if (!host) return false;
    if (host.querySelector(`.thinking-info-box:not([${OWN_ATTR}])`)) return true;
    for (const h3 of host.querySelectorAll("h3.settings-subsection-title")) {
      if (h3.closest(`[${SECTION_ATTR}]`)) continue;
      if (/思考链转译与润色|Thinking Chain Translation/i.test(h3.textContent || "")) return true;
    }
    return false;
  }

  function createSettingsView(deps) {
    const draft = {
      selectedChannelId: null,
      creatingChannel: false,
      name: "",
      baseUrl: "",
      apiKey: "",
      model: "",
      fetchedModels: [],
      customPrompt: "",
      busyAction: null,
      feedback: null,
      promptFeedback: null,
      diagnosis: null,
      hydratedChannelKey: ""
    };

    let mountedSection = null;

    function getState() {
      return deps.getState();
    }

    function syncChannelDraft(settings) {
      if (!settings || draft.creatingChannel) return;
      const channels = Array.isArray(settings.channels) ? settings.channels : [];
      const id = draft.selectedChannelId || settings.activeChannelId;
      const active = channels.find((c) => c.id === id) || channels[0] || null;
      if (!active) return;
      const key = `${active.id}|${active.name}|${active.baseUrl}|${active.model}`;
      if (draft.hydratedChannelKey !== key) {
        draft.hydratedChannelKey = key;
        draft.selectedChannelId = active.id;
        draft.name = active.name || "";
        draft.baseUrl = active.baseUrl || "";
        draft.model = active.model || "";
        draft.apiKey = "";
        draft.fetchedModels = [];
      }
    }

    function activeChannelOf(settings) {
      if (!settings || draft.creatingChannel) return null;
      const channels = Array.isArray(settings.channels) ? settings.channels : [];
      const id = draft.selectedChannelId || settings.activeChannelId;
      return channels.find((c) => c.id === id) || channels[0] || null;
    }

    async function runPatch(patch) {
      try {
        await deps.updateSettings(patch);
      } catch (err) {
        draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
        render();
      }
    }

    function makeRow(label, desc, control) {
      return el("div", { className: "att-settings-row" }, [
        el("div", { className: "att-settings-row-text" }, [
          el("div", { className: "att-settings-row-label", textContent: label }),
          desc ? (typeof desc === "string" ? el("p", { className: "att-settings-row-desc", textContent: desc }) : desc) : null
        ]),
        el("div", { className: "att-settings-row-ctrl" }, control)
      ]);
    }

    function makeSeg(value, options, onChange) {
      return el("div", { className: "att-seg", role: "radiogroup" }, options.map((opt) =>
        el("button", {
          type: "button",
          role: "radio",
          "aria-checked": String(opt.value === value),
          textContent: opt.label,
          onClick: () => { if (opt.value !== value) onChange(opt.value); }
        })
      ));
    }

    function buildContent() {
      const state = getState();
      const settings = state?.settings || null;
      syncChannelDraft(settings);
      const mode = settings?.mode || "off";
      const aiSource = settings?.aiSource || "small-model";
      const trigger = settings?.trigger || "on-finish";
      const layout = settings?.layout || "immersive";
      const style = settings?.style || "concise";
      const translateToolSummary = Boolean(settings?.translateToolSummary);
      const translateSessionTitle = Boolean(settings?.translateSessionTitle);
      const cacheCount = Number(state?.cacheCount || 0);
      const activeChannel = activeChannelOf(settings);
      const channels = Array.isArray(settings?.channels) ? settings.channels : [];
      const bridgeReady = deps.isBridgeAvailable();

      const card = el("div", { className: "att-settings-card" });
      if (!bridgeReady) {
        card.append(el("p", {
          className: "att-warning-note",
          style: "padding: 12px 0;",
          textContent: "插件主进程转译服务未连接：请通过安装脚本部署并重启 Antumi 以启用本地安全桥接。"
        }));
        return card;
      }

      card.append(makeRow(
        "思考过程转译模式",
        "支持免配置机器翻译，或接入 Antumi 小模型 / OpenAI 兼容接口流式翻译润色。",
        makeSeg(mode, [
          { value: "off", label: "关闭" },
          { value: "machine", label: "机器翻译" },
          { value: "ai", label: "AI 翻译润色" }
        ], (next) => { void runPatch({ mode: next }); })
      ));

      if (mode === "ai") {
        card.append(makeRow(
          "AI 翻译来源",
          "直接使用 Antumi 已有小模型免填密钥，或自行配置多个 OpenAI 兼容渠道预设。",
          makeSeg(aiSource, [
            { value: "small-model", label: "Antumi 小模型" },
            { value: "custom", label: "自定义 OpenAI 兼容渠道" }
          ], (next) => { void runPatch({ aiSource: next }); })
        ));

        if (aiSource === "small-model") {
          const sm = deps.detectSmallModelStatus();
          const desc = el("div", { className: "att-settings-row-desc" }, [
            el("span", { textContent: "复用当前会话的 Antumi 原生翻译小模型免填 API Key（不支持自定义润色文风提示词）。" }),
            el("div", null, el("span", {
              className: "att-route-badge",
              "data-missing": sm.ok ? undefined : "true",
              textContent: sm.message
            }))
          ]);
          card.append(makeRow("小模型路由", desc, el("span", { className: "att-cache-badge", textContent: "自动跟随会话" })));
        }
      }

      card.append(makeRow(
        "自动转译触发时机",
        "「完结预译」在最新思考块输出结束后后台静默预热缓存；「点开按需」仅在展开思考折叠块时请求。",
        makeSeg(trigger, [
          { value: "on-finish", label: "完结预译" },
          { value: "on-expand", label: "点开按需" }
        ], (next) => { void runPatch({ trigger: next }); })
      ));

      card.append(makeRow(
        "译文排版视图",
        "在「沉浸纯译文」与「中英段落上下双语对照」之间切换。",
        makeSeg(layout, [
          { value: "immersive", label: "沉浸纯译文" },
          { value: "bilingual", label: "双语上下对照" }
        ], (next) => { void runPatch({ layout: next }); })
      ));

      const localReasoningState = deps.detectConversationReasoningState();
      const reasoningStatus = draft.diagnosis?.conversationHasReasoning || localReasoningState;
      const infoBox = el("div", { className: "att-info-box" }, [
        el("p", {
          className: "att-info-text",
          textContent: "开启后点击展开英文思考块可见译文；本身已是目标语言的思考块自动保留原文；免费机翻在代理环境下会自动跟随系统与 Antumi 代理。"
        }),
        el("div", { className: "att-info-actions" }, [
          el("button", {
            type: "button",
            className: "att-btn",
            disabled: draft.busyAction === "diagnose",
            textContent: draft.busyAction === "diagnose" ? "诊断中…" : "一键诊断",
            onClick: async () => {
              draft.busyAction = "diagnose";
              draft.feedback = null;
              render();
              try {
                draft.diagnosis = await deps.diagnose();
              } catch (err) {
                draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
              } finally {
                draft.busyAction = null;
                render();
              }
            }
          }),
          el("button", {
            type: "button",
            className: "att-btn",
            disabled: draft.busyAction === "clearCache",
            textContent: "清空缓存",
            onClick: async () => {
              draft.busyAction = "clearCache";
              draft.feedback = null;
              render();
              try {
                await deps.clearCache();
                draft.feedback = { ok: true, text: "译文缓存已清空。" };
              } catch (err) {
                draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
              } finally {
                draft.busyAction = null;
                render();
              }
            }
          }),
          el("span", { className: "att-cache-badge", textContent: `缓存 ${cacheCount} 条` })
        ])
      ]);

      if (reasoningStatus === "no-text") {
        infoBox.append(el("p", {
          className: "att-warning-note",
          textContent: "当前会话或所选模型未向界面输出可展开的思考正文（仅显示状态耗时），因此无思考正文可译；工具步骤摘要与会话标题翻译仍正常工作。"
        }));
      }
      if (draft.diagnosis) {
        infoBox.append(el("div", { className: "att-diagnose-list" }, [
          el("div", { className: "att-diagnose-item" }, [
            el("span", { className: "att-diagnose-dot", "data-ok": String(Boolean(draft.diagnosis.proxy?.ok)) }),
            el("span", { textContent: draft.diagnosis.proxy?.message || "" })
          ]),
          el("div", { className: "att-diagnose-item" }, [
            el("span", { className: "att-diagnose-dot", "data-ok": String(Boolean(draft.diagnosis.engine?.ok)) }),
            el("span", { textContent: `${draft.diagnosis.engine?.label || "引擎"}: ${draft.diagnosis.engine?.message || ""}` })
          ])
        ]));
      }
      card.append(infoBox);

      card.append(makeRow(
        "「正在探索」工具摘要翻译",
        "仅批量翻译探索/工具列表中的自然语言短句（默认关闭），自动保护文件名、路径、行号与退出码，关闭后立即无损还原原文。",
        el("button", {
          type: "button",
          className: "att-status-toggle",
          "data-active": String(translateToolSummary),
          "aria-pressed": String(translateToolSummary),
          textContent: translateToolSummary ? "已开启" : "已关闭",
          onClick: () => { void runPatch({ translateToolSummary: !translateToolSummary }); }
        })
      ));

      card.append(makeRow(
        "会话标题自动翻译",
        "仅在渲染层翻译英文会话标题（默认关闭），不修改底层会话数据，自动跳过时间戳/文件名/路径，关闭后立即无损还原原文。",
        el("button", {
          type: "button",
          className: "att-status-toggle",
          "data-active": String(translateSessionTitle),
          "aria-pressed": String(translateSessionTitle),
          textContent: translateSessionTitle ? "已开启" : "已关闭",
          onClick: () => { void runPatch({ translateSessionTitle: !translateSessionTitle }); }
        })
      ));

      if (mode === "ai" && aiSource === "custom") {
        card.append(makeRow(
          "润色文风预设",
          "选择 AI 润色思考正文时的表达风格。",
          makeSeg(style, [
            { value: "engineering", label: "专业工程手稿" },
            { value: "concise", label: "精炼核心要点" },
            { value: "custom", label: "自定义提示词" }
          ], (next) => { void runPatch({ style: next }); })
        ));

        if (style === "custom") {
          const promptArea = el("textarea", {
            className: "att-prompt-textarea",
            placeholder: settings?.hasCustomPrompt ? "已保存在本机（留空保持不变）" : "输入你偏好的翻译润色风格与约束…"
          });
          promptArea.value = draft.customPrompt;
          promptArea.addEventListener("input", () => { draft.customPrompt = promptArea.value; });

          const promptEditor = el("div", { className: "att-prompt-editor" }, [
            el("div", { className: "att-prompt-head" }, [
              el("span", {
                textContent: settings?.hasCustomPrompt
                  ? `已保存自定义提示词（${settings.customPromptMask || ""}）`
                  : "尚未保存自定义提示词"
              }),
              el("div", { className: "att-channel-actions" }, [
                el("button", {
                  type: "button",
                  className: "att-btn is-primary is-sm",
                  disabled: draft.busyAction === "prompt",
                  textContent: "保存提示词",
                  onClick: async () => {
                    if (!draft.customPrompt.trim()) {
                      draft.promptFeedback = { ok: false, text: "请先输入自定义提示词内容。" };
                      render();
                      return;
                    }
                    draft.busyAction = "prompt";
                    draft.promptFeedback = null;
                    render();
                    try {
                      await deps.updateSettings({ customPrompt: draft.customPrompt.trim() });
                      draft.customPrompt = "";
                      draft.promptFeedback = { ok: true, text: "自定义提示词已保存。" };
                    } catch (err) {
                      draft.promptFeedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                    } finally {
                      draft.busyAction = null;
                      render();
                    }
                  }
                }),
                settings?.hasCustomPrompt
                  ? el("button", {
                      type: "button",
                      className: "att-btn is-sm",
                      disabled: draft.busyAction === "prompt",
                      textContent: "清除提示词",
                      onClick: async () => {
                        draft.busyAction = "prompt";
                        draft.promptFeedback = null;
                        render();
                        try {
                          await deps.updateSettings({ customPrompt: null });
                          draft.customPrompt = "";
                          draft.promptFeedback = { ok: true, text: "自定义提示词已清除。" };
                        } catch (err) {
                          draft.promptFeedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                        } finally {
                          draft.busyAction = null;
                          render();
                        }
                      }
                    })
                  : null
              ])
            ]),
            promptArea,
            draft.promptFeedback ? el("p", {
              className: "att-feedback",
              "data-error": String(!draft.promptFeedback.ok),
              textContent: draft.promptFeedback.text
            }) : null
          ]);
          card.append(promptEditor);
        }

        const pills = el("div", { className: "att-channel-pills" }, [
          ...channels.map((ch) => {
            const isActive = !draft.creatingChannel && activeChannel?.id === ch.id;
            return el("span", { className: "att-channel-pill", "data-active": String(isActive) }, [
              el("button", {
                type: "button",
                className: "att-channel-pill-select",
                textContent: ch.name,
                onClick: () => {
                  draft.creatingChannel = false;
                  draft.selectedChannelId = ch.id;
                  draft.hydratedChannelKey = "";
                  draft.feedback = null;
                  if (settings?.activeChannelId !== ch.id) void runPatch({ activeChannelId: ch.id });
                  else render();
                }
              }),
              channels.length > 1
                ? el("button", {
                    type: "button",
                    className: "att-channel-pill-remove",
                    "aria-label": "删除渠道",
                    textContent: "×",
                    onClick: async (e) => {
                      e.stopPropagation();
                      draft.busyAction = "delete";
                      draft.feedback = null;
                      render();
                      try {
                        const next = await deps.deleteChannel(ch.id);
                        draft.creatingChannel = false;
                        draft.selectedChannelId = next?.settings?.activeChannelId || null;
                        draft.hydratedChannelKey = "";
                        draft.feedback = { ok: true, text: "渠道已删除。" };
                      } catch (err) {
                        draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                      } finally {
                        draft.busyAction = null;
                        render();
                      }
                    }
                  })
                : null
            ]);
          }),
          el("button", {
            type: "button",
            className: "att-channel-pill",
            "data-active": String(draft.creatingChannel),
            textContent: "+ 新增渠道",
            onClick: () => {
              draft.creatingChannel = true;
              draft.selectedChannelId = null;
              draft.hydratedChannelKey = "";
              draft.name = "";
              draft.baseUrl = "";
              draft.apiKey = "";
              draft.model = "";
              draft.fetchedModels = [];
              draft.feedback = null;
              render();
            }
          })
        ]);

        const nameInput = el("input", { type: "text", className: "att-input", placeholder: "OpenAI 兼容主力渠道" });
        nameInput.value = draft.name;
        nameInput.addEventListener("input", () => { draft.name = nameInput.value; });

        const urlInput = el("input", { type: "url", className: "att-input is-mono", placeholder: "https://api.openai.com/v1" });
        urlInput.value = draft.baseUrl;
        urlInput.addEventListener("input", () => { draft.baseUrl = urlInput.value; });

        const keyInput = el("input", {
          type: "password",
          className: "att-input is-mono",
          autocomplete: "off",
          placeholder: !draft.creatingChannel && activeChannel?.hasKey
            ? `已保存 ${activeChannel.keyMask || ""}（留空保持不变）`
            : "sk-..."
        });
        keyInput.value = draft.apiKey;
        keyInput.addEventListener("input", () => { draft.apiKey = keyInput.value; });

        const modelInput = el("input", { type: "text", className: "att-input is-mono", placeholder: "deepseek-chat / gpt-4o-mini" });
        modelInput.value = draft.model;
        modelInput.addEventListener("input", () => { draft.model = modelInput.value; });

        const modelField = el("div", { className: "att-field" }, [
          el("div", { className: "att-field-head" }, el("span", { className: "att-field-label", textContent: "模型 ID (Model)" })),
          el("div", { className: "att-inline-row" }, [
            modelInput,
            el("button", {
              type: "button",
              className: "att-btn",
              disabled: draft.busyAction === "models",
              textContent: draft.busyAction === "models" ? "拉取中…" : "拉取模型列表",
              onClick: async () => {
                draft.busyAction = "models";
                draft.feedback = null;
                render();
                try {
                  const res = await deps.fetchModels({
                    channelId: draft.creatingChannel ? null : (activeChannel?.id || null),
                    baseUrl: draft.baseUrl.trim(),
                    apiKey: draft.apiKey.trim() || undefined
                  });
                  if (res.ok) {
                    draft.fetchedModels = Array.isArray(res.models) ? res.models : [];
                    draft.feedback = {
                      ok: true,
                      text: draft.fetchedModels.length ? `已拉取 ${draft.fetchedModels.length} 个模型。` : (res.message || "接口连接成功，但未返回模型列表。")
                    };
                  } else {
                    draft.feedback = { ok: false, text: res.message || "拉取模型列表失败。" };
                  }
                } catch (err) {
                  draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                } finally {
                  draft.busyAction = null;
                  render();
                }
              }
            })
          ])
        ]);

        if (draft.fetchedModels.length > 0) {
          modelField.append(el("div", { className: "att-model-picks" }, draft.fetchedModels.slice(0, 60).map((m) =>
            el("button", {
              type: "button",
              className: "att-model-chip",
              "data-active": String(draft.model === m),
              textContent: m,
              onClick: () => { draft.model = m; render(); }
            })
          )));
        }

        const channelSection = el("div", { className: "att-channel-section" }, [
          el("div", { className: "att-channel-header" }, [
            el("span", { className: "att-channel-title", textContent: "OpenAI 兼容渠道预设" }),
            pills
          ]),
          el("div", { className: "att-channel-grid" }, [
            el("label", { className: "att-field" }, [
              el("div", { className: "att-field-head" }, el("span", { className: "att-field-label", textContent: "渠道名称" })),
              nameInput
            ]),
            el("label", { className: "att-field" }, [
              el("div", { className: "att-field-head" }, el("span", { className: "att-field-label", textContent: "接口地址 (Base URL)" })),
              urlInput
            ]),
            el("div", { className: "att-field" }, [
              el("div", { className: "att-field-head" }, [
                el("span", { className: "att-field-label", textContent: "接口密钥 (API Key)" }),
                !draft.creatingChannel && activeChannel?.hasKey
                  ? el("span", { className: "att-key-meta" }, [
                      el("span", { textContent: `✓ ${activeChannel.keyMask || ""}` }),
                      el("button", {
                        type: "button",
                        className: "att-btn is-sm",
                        disabled: draft.busyAction === "clearKey",
                        textContent: "清除密钥",
                        onClick: async () => {
                          draft.busyAction = "clearKey";
                          draft.feedback = null;
                          render();
                          try {
                            await deps.clearChannelKey(activeChannel.id);
                            draft.apiKey = "";
                            draft.feedback = { ok: true, text: "密钥已清除。" };
                          } catch (err) {
                            draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                          } finally {
                            draft.busyAction = null;
                            render();
                          }
                        }
                      })
                    ])
                  : null
              ]),
              keyInput
            ]),
            modelField
          ]),
          el("div", { className: "att-channel-actions" }, [
            el("button", {
              type: "button",
              className: "att-btn is-primary",
              disabled: draft.busyAction === "save",
              textContent: draft.busyAction === "save" ? "保存中…" : "保存渠道配置",
              onClick: async () => {
                if (!draft.name.trim()) {
                  draft.feedback = { ok: false, text: "请填写渠道名称。" };
                  render();
                  return;
                }
                draft.busyAction = "save";
                draft.feedback = null;
                render();
                try {
                  const next = await deps.saveChannel({
                    id: draft.creatingChannel ? null : (activeChannel?.id || null),
                    name: draft.name.trim(),
                    baseUrl: draft.baseUrl.trim(),
                    model: draft.model.trim(),
                    apiKey: draft.apiKey.trim() || undefined,
                    activate: true
                  });
                  draft.creatingChannel = false;
                  draft.selectedChannelId = next?.settings?.activeChannelId || null;
                  draft.hydratedChannelKey = "";
                  draft.apiKey = "";
                  draft.feedback = { ok: true, text: "渠道配置已保存。" };
                } catch (err) {
                  draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                } finally {
                  draft.busyAction = null;
                  render();
                }
              }
            }),
            el("button", {
              type: "button",
              className: "att-btn",
              disabled: draft.busyAction === "test",
              textContent: draft.busyAction === "test" ? "测试中…" : "发送测试消息",
              onClick: async () => {
                draft.busyAction = "test";
                draft.feedback = null;
                render();
                try {
                  const res = await deps.testChannel({
                    channelId: draft.creatingChannel ? null : (activeChannel?.id || null),
                    baseUrl: draft.baseUrl.trim(),
                    apiKey: draft.apiKey.trim() || undefined,
                    model: draft.model.trim()
                  });
                  draft.feedback = res.ok
                    ? { ok: true, text: `测试通过（${res.latencyMs}ms）：${res.reply || ""}` }
                    : { ok: false, text: res.message || "测试失败。" };
                } catch (err) {
                  draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                } finally {
                  draft.busyAction = null;
                  render();
                }
              }
            }),
            el("button", {
              type: "button",
              className: "att-btn",
              disabled: draft.busyAction === "clearCache",
              textContent: "清空缓存",
              onClick: async () => {
                draft.busyAction = "clearCache";
                draft.feedback = null;
                render();
                try {
                  await deps.clearCache();
                  draft.feedback = { ok: true, text: "译文缓存已清空。" };
                } catch (err) {
                  draft.feedback = { ok: false, text: err instanceof Error ? err.message : String(err) };
                } finally {
                  draft.busyAction = null;
                  render();
                }
              }
            }),
            el("span", { className: "att-cache-badge", textContent: `缓存 ${cacheCount} 条` })
          ]),
          draft.feedback ? el("p", {
            className: "att-feedback",
            "data-error": String(!draft.feedback.ok),
            textContent: draft.feedback.text
          }) : null,
          el("p", {
            className: "att-privacy-hint",
            textContent: "密钥与自定义提示词仅以受限权限保存在本机插件目录，脱敏展示，不会对外上传。"
          })
        ]);
        card.append(channelSection);
      } else if (draft.feedback) {
        card.append(el("p", {
          className: "att-feedback",
          style: "padding: 0 0 12px;",
          "data-error": String(!draft.feedback.ok),
          textContent: draft.feedback.text
        }));
      }

      return card;
    }

    function isEditingInside() {
      const ae = typeof document !== "undefined" ? document.activeElement : null;
      return Boolean(mountedSection && ae && mountedSection.contains(ae) && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA"));
    }

    function updateCacheBadges(count) {
      if (!mountedSection) return;
      for (const badge of mountedSection.querySelectorAll(".att-cache-badge")) {
        if (/^缓存\s+\d+\s+条$/.test(badge.textContent || "")) {
          badge.textContent = `缓存 ${count} 条`;
        }
      }
    }

    function render(force = true) {
      const host = findSettingsHost();
      if (!host || hasNativeSettingsSection(host)) {
        if (mountedSection && mountedSection.isConnected) mountedSection.remove();
        mountedSection = null;
        return;
      }
      const newlyMounted = !mountedSection || !mountedSection.isConnected || mountedSection.parentElement !== host;
      if (newlyMounted) {
        if (mountedSection && mountedSection.isConnected) mountedSection.remove();
        mountedSection = el("section", {
          className: "settings-subsection att-settings-section",
          [OWN_ATTR]: "true",
          [SECTION_ATTR]: "true"
        });
        host.appendChild(mountedSection);
      } else if (!force || isEditingInside()) {
        updateCacheBadges(Number(getState()?.cacheCount || 0));
        return;
      }
      mountedSection.innerHTML = "";
      mountedSection.append(
        el("h3", { className: "settings-subsection-title" }, [
          el("span", { textContent: "思考链转译与润色" }),
          el("span", { className: "att-settings-badge", textContent: "插件" })
        ]),
        buildContent()
      );
    }

    function sync() {
      render(false);
    }

    function destroy() {
      if (mountedSection && mountedSection.isConnected) mountedSection.remove();
      mountedSection = null;
    }

    return { render, sync, updateCacheBadges, destroy, isMounted: () => Boolean(mountedSection && mountedSection.isConnected) };
  }

  const api = { OWN_ATTR, SECTION_ATTR, findSettingsHost, hasNativeSettingsSection, createSettingsView };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.__antumiThinkingTranslate = root.__antumiThinkingTranslate || {};
    root.__antumiThinkingTranslate.settingsView = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
