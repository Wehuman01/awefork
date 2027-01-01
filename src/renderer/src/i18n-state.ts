/**
 * State-surface dictionary: zh/en entries for every user-visible string
 * state.ts produces — history entry labels, actionError toasts, confirm()
 * messages, delete/archive guards and update-download notices.
 *
 * Merged into i18n.ts's DICT at module load, so lookups go through that
 * file's single `t()` (same `{name}` interpolation and unknown-key
 * passthrough semantics). History labels are
 * computed at action time through `t()`, so entries persist in the locale
 * that was active when the action happened (zh by default).
 */
type Entry = { zh: string; en: string };

export const dict: Record<string, Entry> = {
  // ── archive view fallback / status text ────────────────────────────────
  "state.deletedSessionTitle": { zh: "(已删除)", en: "(deleted)" },

  // ── compression (🗜 toast + errors) ────────────────────────────────────
  "state.compressedToast": {
    zh: "🗜 已压缩「{title}」— 历史仍完整保留，后续对话只携带摘要与最近几轮",
    en: '🗜 Compressed "{title}" — history is kept intact; later prompts carry the summary plus the most recent turns',
  },
  "state.sessionRunningCompress": {
    zh: "会话正在运行，等它结束后再压缩",
    en: "Session is running — wait for it to finish before compressing",
  },
  "state.compressInFlight": {
    zh: "这个会话正在压缩，等它完成再试",
    en: "This session is already compressing — wait for it to finish",
  },
  "state.noModelsForCompress": {
    zh: "暂时拿不到模型列表，无法压缩",
    en: "Model list unavailable right now; can't compress",
  },
  "state.compressFailed": { zh: "压缩失败：{error}", en: "Compress failed: {error}" },
  "state.parallelDuplicateModels": {
    zh: "所选模型重复，请调整后再发送。",
    en: "The selected models include a duplicate. Adjust the list and try again.",
  },
  "state.parallelGroupBusy": {
    zh: "这个会话上一轮多模型发送还没有结束，稍后再试。",
    en: "A parallel round from this session is still running. Try again once it settles.",
  },
  "state.parallelNoReplies": {
    zh: "没有收到可汇总的回答。",
    en: "No usable replies were received to summarize.",
  },
  "state.parallelSummaryFailed": {
    zh: "回答已保留，但汇总失败：{error}",
    en: "The answers were kept, but summarization failed: {error}",
  },
  "state.parallelTargetTimeout": {
    zh: "这个模型长时间没有回报结果，可能后端已断开。可以单独重试。",
    en: "This model never reported back — the backend may have dropped. Retry it on its own.",
  },
  "state.parallelTargetStopped": {
    zh: "这个模型的回答已手动停止。可以单独重试。",
    en: "This model's answer was stopped by hand. Retry it on its own.",
  },
  "state.parallelSummaryTimeout": {
    zh: "汇总长时间没有完成，可能后端已断开。回答已保留，可重新汇总。",
    en: "The summary never finished — the backend may have dropped. The answers are kept; summarize again.",
  },
  "state.parallelDefaultModel": { zh: "Agent 默认模型", en: "Agent default model" },
  "state.parallelBranchSessionTitle": {
    zh: "同题 · {prompt} · {model} · {time}",
    en: "Parallel · {prompt} · {model} · {time}",
  },
  "state.parallelSummarySessionTitle": {
    zh: "汇总 · {prompt} · {time}",
    en: "Summary · {prompt} · {time}",
  },
  "state.digestSessionTitle": {
    zh: "总结 · {titles} · {time}",
    en: "Digest · {titles} · {time}",
  },
  "state.digestPicksMaxed": {
    zh: "一次最多选择 {max} 项，请先移除一项。",
    en: "Select up to {max} sources. Remove one to add another.",
  },
  "state.digestNoTurns": {
    zh: "找不到可总结的回合，请检查「{titles}」。",
    en: "No available turns found for “{titles}”. Check the selection.",
  },
  "state.digestForkFailed": {
    zh: "创建总结分支失败：{error}",
    en: "Could not create the digest branch: {error}",
  },
  "state.digestStarting": {
    zh: "上一份总结还在创建，请稍候再试。",
    en: "The previous summary is still being created — try again in a moment.",
  },
  "state.digestPickPending": {
    zh: "这个回合的回答还在生成，完成后再选择。",
    en: "This turn's answer is still being written. Select it once it finishes.",
  },
  "state.draftAnchorPending": {
    zh: "当前回合还在同步，请稍后再试。",
    en: "This turn is still syncing. Try again in a moment.",
  },
  "state.digestTimeout": {
    zh: "总结长时间没有完成，可能后端已断开。可重新总结。",
    en: "The digest never finished — the backend may have dropped. Summarize again.",
  },
  "state.digestNoText": {
    zh: "总结已结束，但未收到可展示的正文。",
    en: "The digest finished without readable text.",
  },
  "state.digestSourcesGone": {
    zh: "找不到原始回合，历史版本仍可查看。",
    en: "A source is unavailable. Earlier summaries remain readable.",
  },
  "state.digestInputTooLarge": {
    zh: "总结输入过长（最多 {max} 字符），请减少来源或缩短回答。",
    en: "The digest input is too large (up to {max} characters). Remove a source or shorten the answers.",
  },
  "state.digestFinishedClosedTab": {
    zh: "总结完成。来源标签已关闭，可从原故事打开总结分支。",
    en: "Digest finished. The source tab is closed; open the digest branch from its story.",
  },
  "state.compressForkTitle": {
    zh: "🧹 压缩 · {title}",
    en: "🧹 Compact · {title}",
  },

  // ── history labels: pins / marks / tags ────────────────────────────────
  "state.pinLabel": { zh: "置顶「{title}」", en: 'Pinned "{title}"' },
  "state.unpinLabel": { zh: "取消置顶「{title}」", en: 'Unpinned "{title}"' },
  "state.markLabel": { zh: "标记关键对话「{title}」", en: 'Marked key turn "{title}"' },
  "state.unmarkLabel": { zh: "取消关键标记「{title}」", en: 'Unmarked key turn "{title}"' },
  "state.tagsAddLabel": {
    zh: "添加标签「{tags}」到「{title}」",
    en: 'Added tags "{tags}" to "{title}"',
  },
  "state.tagsRemoveLabel": {
    zh: "从「{title}」移除标签「{tags}」",
    en: 'Removed tags "{tags}" from "{title}"',
  },
  "state.tagsModifyLabel": { zh: "修改「{title}」的标签", en: 'Changed tags of "{title}"' },
  "state.tagColorReset": {
    zh: "恢复标签「{tag}」默认色",
    en: 'Reset tag "{tag}" to its default color',
  },
  "state.tagColorSet": { zh: "设置标签「{tag}」颜色", en: 'Set tag "{tag}" color' },
  "state.tagDeleteLabel": { zh: "删除标签「{tag}」", en: 'Deleted tag "{tag}"' },

  // ── history labels: fork tag inheritance / subtree ─────────────────────
  "state.forkPrefAlways": { zh: "始终继承", en: "Always inherit" },
  "state.forkPrefNever": { zh: "从不继承", en: "Never inherit" },
  "state.forkPrefAsk": { zh: "每次询问", en: "Ask every time" },
  "state.forkPrefLabel": {
    zh: "「{title}」分叉时继承标签：{mode}",
    en: 'Fork tag inheritance for "{title}": {mode}',
  },
  "state.subtreeTagsLabel": {
    zh: "标签「{tags}」应用到「{title}」的 {n} 个子会话",
    en: 'Applied tags "{tags}" to {n} child sessions of "{title}"',
  },
  "state.forkInheritTagsFailed": {
    zh: "分叉已创建，但标签继承失败：{error}",
    en: "Fork created, but tag inheritance failed: {error}",
  },

  // ── session delete (guards, confirm, label) ────────────────────────────
  "state.sessionRunningDelete": {
    zh: "会话正在运行，先停止再删除。",
    en: "Session is running — stop it before deleting.",
  },
  "state.queueFull": {
    zh: "这个会话已排了 {n} 条，等它跑完一些再排。",
    en: "This session already has {n} prompts queued — let some drain first.",
  },
  "state.redoSessionGone": {
    zh: "会话已不存在，无法重做删除。",
    en: "Session no longer exists; cannot redo the delete.",
  },
  "state.confirmRedelete": { zh: "再删除会话「{title}」？", en: 'Delete session "{title}" again?' },
  "state.confirmDeleteSession": {
    zh: "删除会话「{title}」？\n将删除这条会话的全部回合（不只是这张卡片），分出去的子分支保留。\n删除后可随时按 ⌘/Ctrl+Z 撤销，或在右下角历史面板回退。",
    en: 'Delete session "{title}"?\nThis removes every turn of the session (not just this card); forked branches are kept.\nYou can undo anytime with ⌘/Ctrl+Z, or step back in the history panel at the bottom right.',
  },
  "state.deleteSessionLabel": { zh: "删除会话「{title}」", en: 'Deleted session "{title}"' },
  "state.deleteTurnLabel": { zh: "删除回合「{title}」", en: 'Deleted turn "{title}"' },

  // ── history labels: archive / restore / create / dirs / rename ─────────
  "state.archiveSessionLabel": { zh: "归档会话「{title}」", en: 'Archived session "{title}"' },
  "state.archiveDirectoryLabel": {
    zh: "归档目录「{path}」",
    en: 'Archived directory "{path}"',
  },
  "state.restoreSessionLabel": { zh: "恢复会话「{title}」", en: 'Restored session "{title}"' },
  "state.restoreDirectoryLabel": {
    zh: "恢复目录「{path}」",
    en: 'Restored directory "{path}"',
  },
  "state.createSessionLabel": { zh: "新建会话「{title}」", en: 'Created session "{title}"' },
  "state.renameLabel": { zh: "重命名「{from}」→「{to}」", en: 'Renamed "{from}" → "{to}"' },

  // ── prompts / abort / export ───────────────────────────────────────────
  "state.sendPromptLabel": { zh: "发送消息「{text}」", en: 'Sent message "{text}"' },
  "state.abortRunLabel": { zh: "停止运行「{title}」", en: 'Stopped run "{title}"' },
  "state.exportSessionLabel": {
    zh: "导出独立会话「{title}」",
    en: 'Exported standalone session "{title}"',
  },
  "state.exportFailed": { zh: "导出失败：{error}", en: "Export failed: {error}" },
  "state.branchExportFallbackTitle": { zh: "awefork 分支", en: "awefork branch" },
  "state.terminalOpenFailed": {
    zh: "无法在终端中打开会话",
    en: "Couldn't open the session in a terminal",
  },

  // ── backend switch / update download ──────────────────────────────────
  "state.switchBackendFailed": {
    zh: "无法切换到 {backend}。",
    en: "Couldn't switch to {backend}.",
  },
  "state.installFailed": {
    zh: "安装 {backend} 失败。",
    en: "Couldn't install {backend}.",
  },
  "state.updaterLaunched": {
    zh: "更新安装器已启动，按提示完成安装",
    en: "Update installer launched — follow the prompts to finish",
  },
  "state.downloadFailed": { zh: "下载失败", en: "Download failed" },
  "state.downloadFailedRetry": {
    zh: "下载失败，可重试或手动下载",
    en: "Download failed — retry or download manually",
  },
};
