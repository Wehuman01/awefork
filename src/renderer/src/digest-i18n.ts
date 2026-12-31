import { locale } from "./i18n";

const dictionary = {
  // ── digest dialog ─────────────────────────────────────────────────────
  title: { zh: "AI 总结", en: "AI summary" },
  hint: {
    zh: "选择已打开的故事，把记录汇总成一份总结。",
    en: "Pick open stories and turn their records into one summary.",
  },
  count: { zh: "{n} / {max}", en: "{n} / {max}" },
  pickedHint: {
    zh: "按画布上的选择顺序总结；重复上文只计一次。要改选择，回到画布点选。",
    en: "Summarized in canvas selection order. Shared context counts once. Edit picks on the canvas.",
  },
  canvasHint: { zh: "已选中的回答", en: "Selected answers" },
  storyHint: { zh: "选择要收录的故事", en: "Pick the stories to include" },
  maxed: { zh: "最多 {max} 项", en: "Up to {max} sources" },
  noSources: { zh: "请先在画布上选择回答", en: "Select answers on the canvas first" },
  noStories: { zh: "尚未选择故事", en: "No stories picked yet" },
  empty: {
    zh: "还没有打开的故事。先在画布上打开几条故事。",
    en: "No stories open yet. Open some stories on the canvas first.",
  },
  sources: { zh: "来源", en: "Sources" },
  scopeLabel: { zh: "来源范围", en: "Source scope" },
  scopeStory: { zh: "整条故事", en: "Whole story" },
  scopeTurn: { zh: "仅选中回合", en: "Selected turns only" },
  scopeContext: { zh: "包含上文", en: "Include prior context" },
  scopeStoryHint: {
    zh: "收录每条故事的全部轮次；过长时保留最近 20 轮，并在总结里注明省略。",
    en: "Every turn of each story; long stories keep the recent 20 turns, with omissions noted.",
  },
  scopeTurnHint: {
    zh: "每个选中的问题及其回答，不带入之前的对话。",
    en: "Each selected question and its answer, without earlier conversation.",
  },
  contextHint: {
    zh: "带上选中回合之前的分支上文；排除后续回答，重复的上文只计一次。",
    en: "Include prior branch history through each selection, excluding later replies. Shared context counts once.",
  },
  summaryModel: { zh: "总结模型", en: "Summary model" },
  lengthBrief: { zh: "精简", en: "Brief" },
  lengthStandard: { zh: "标准", en: "Standard" },
  lengthLabel: { zh: "总结长度", en: "Summary length" },
  methodLabel: { zh: "总结方式", en: "Summary approach" },
  synthesize: { zh: "综合归纳", en: "Synthesize" },
  synthesizeHint: {
    zh: "提炼要点、关联、分歧和下一步",
    en: "Key points, connections, differences and next steps",
  },
  verify: { zh: "交叉验证", en: "Cross-check" },
  verifyHint: {
    zh: "逐项核对证据，标出矛盾与待核实之处",
    en: "Check evidence, contradictions and open questions",
  },
  compare: { zh: "对比权衡", en: "Compare" },
  compareHint: {
    zh: "比较优势、局限和适用条件",
    en: "Compare strengths, limitations and trade-offs",
  },
  custom: { zh: "自定义", en: "Custom" },
  customHint: { zh: "按你的要求组织总结", en: "Follow your requested format" },
  instructions: { zh: "补充要求（选填）", en: "Additional requirements (optional)" },
  instructionsRequired: { zh: "总结要求", en: "Requirements" },
  instructionsPlaceholder: {
    zh: "例如：标出三个模型的分歧，说明哪些判断还缺少证据。",
    en: "For example: identify disagreements and claims that still lack evidence.",
  },
  instructionsHint: { zh: "会随这一版总结一起保存。", en: "Saved with this summary version." },
  destination: { zh: "生成在「{title}」", en: "Created in “{title}”" },
  start: { zh: "生成总结", en: "Generate summary" },
  cancel: { zh: "取消", en: "Cancel" },
  compareTitle: { zh: "并排对比", en: "Side-by-side comparison" },
  comparePanelHint: {
    zh: "每个回答保留完整原文；可以逐个或一次复制。",
    en: "Full source text. Copy one answer or all of them.",
  },
  prompt: { zh: "提问", en: "Prompt" },
  answer: { zh: "回答", en: "Answer" },
  copy: { zh: "复制", en: "Copy" },
  copyAll: { zh: "复制全部", en: "Copy all" },
  summarize: { zh: "✦ AI 总结", en: "✦ AI summary" },
  // ── digest reading panel ──────────────────────────────────────────────
  panelTitle: { zh: "AI 总结", en: "AI summary" },
  summaryInput: { zh: "总结输入（含来源原文）", en: "Summary input (source records)" },
  summaryTab: { zh: "总结", en: "Summary" },
  conversationTab: { zh: "总结分支对话", en: "Summary conversation" },
  version: { zh: "第 {n} 版", en: "Version {n}" },
  historical: { zh: "历史版本（只读）", en: "Earlier version (read-only)" },
  historicalLoading: {
    zh: "这一版总结的正文还没载入，打开它的分支即可查看。",
    en: "This version's text is not loaded yet — open its branch to read it.",
  },
  by: { zh: "由 {model} 总结 · 纳入 {n} 项来源", en: "By {model} · {n} sources included" },
  sourceMeta: { zh: "{turns} 轮 · {chars} 字", en: "{turns} turns · {chars} chars" },
  sourceOmitted: { zh: "省略 {n} 轮", en: "{n} turns omitted" },
  sourceScopeTurn: { zh: "仅一轮", en: "One turn" },
  openStory: { zh: "查看原始回合", en: "View source turn" },
  running: { zh: "总结中…", en: "Summarizing…" },
  failed: { zh: "总结失败，来源仍可打开。", en: "Summary failed. Sources remain available below." },
  unknown: {
    zh: "总结状态待确认，可打开分支检查或重新总结。",
    en: "Summary status is unknown. Open its branch to check, or run it again.",
  },
  noText: {
    zh: "总结已结束，但未收到可展示的正文。",
    en: "Summary finished without readable text.",
  },
  resummarize: { zh: "重新总结", en: "Summarize again" },
} as const;

export function dt(
  key: keyof typeof dictionary,
  values: Record<string, string | number> = {},
): string {
  return dictionary[key][locale.value].replace(/\{(\w+)\}/g, (match, name: string) =>
    String(values[name] ?? match),
  );
}
