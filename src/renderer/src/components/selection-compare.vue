<template>
  <Teleport to="body">
    <div v-if="visible" class="csd-backdrop" @mousedown.self="close">
      <section
        class="csd" role="dialog" aria-modal="true" :aria-label="dt('compareTitle')"
        @mousedown.stop @keydown.esc.stop.prevent="close"
      >
        <header class="csd-head">
          <div><span class="csd-spark">✦</span><strong>{{ dt('compareTitle') }}</strong></div>
          <span>{{ dt('count', {n: sources.length, max: MAX_DIGEST_STORIES}) }}</span>
          <button type="button" :aria-label="t('settings.close')" @click="close">✕</button>
        </header>
        <p class="csd-hint">{{ dt('comparePanelHint') }}</p>
        <div class="csd-grid">
          <article v-for="(source, index) in sources" :key="sourceKey(source)">
            <div class="csd-source-head">
              <span class="csd-num">{{ index + 1 }}</span>
              <span :title="source.title">{{ source.title }}</span>
              <button type="button" :title="dt('openStory')" @click="visit(source)">↗</button>
            </div>
            <p v-if="source.prompt" class="csd-prompt">{{ source.prompt }}</p>
            <MarkdownView v-if="source.reply" class="csd-reply" :source="source.reply" />
            <p v-else class="csd-empty">{{ t('cmp.noText') }}</p>
            <button type="button" class="csd-copy" @click="copy([source])">{{ dt('copy') }}</button>
          </article>
        </div>
        <footer class="csd-foot">
          <button type="button" @click="copy(sources)">{{ dt('copyAll') }}</button>
          <button type="button" class="csd-summarize" @click="summarize">{{ dt('summarize') }}</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DigestStorySource } from "../../../shared/digest-types";
import { dt } from "../digest-i18n";
import { flashNotice } from "../files";
import { t } from "../i18n";
import { MAX_DIGEST_STORIES, openDigestSource, pickedTurns, store } from "../state";
import { MarkdownView } from "./markdown-view";

const emit = defineEmits<{ summarize: [] }>();
const visible = ref(false);
const sources = computed(() =>
  pickedTurns.value.map((turn, index) => ({
    key: `${turn.sessionId}:${turn.messageId}`,
    title: store.digestPicks[index]?.title ?? turn.title,
    sessionId: turn.sessionId,
    turnMessageId: `${turn.sessionId}:${turn.messageId}`,
    prompt: turn.prompt,
    reply: turn.reply,
    model: turn.model,
  })),
);
function sourceKey(source: (typeof sources.value)[number]): string {
  return source.key;
}
function close(): void {
  visible.value = false;
}
function visit(source: Pick<DigestStorySource, "sessionId" | "turnMessageId">): void {
  close();
  void openDigestSource(source);
}
function textOf(list: readonly (typeof sources.value)[number][]): string {
  return list
    .map((source, index) =>
      [
        `## ${index + 1}. ${source.title}${source.model ? ` · ${source.model}` : ""}`,
        source.prompt ? `### ${dt("prompt")}\n${source.prompt}` : "",
        `### ${dt("answer")}\n${source.reply || t("cmp.noText")}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n---\n\n");
}
async function copy(list: readonly (typeof sources.value)[number][]): Promise<void> {
  try {
    await navigator.clipboard.writeText(textOf(list));
    flashNotice(t("msg.copied"));
  } catch {
    flashNotice(t("files.copyFailed"));
  }
}
function summarize(): void {
  close();
  emit("summarize");
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  close();
}
watch(visible, (value, _old, cleanup) => {
  if (!value) return;
  window.addEventListener("keydown", onKeydown);
  cleanup(() => window.removeEventListener("keydown", onKeydown));
});
// The toolbar opens this through its component ref; it is mounted once with the toolbar.
defineExpose({
  show(value: boolean) {
    visible.value = value;
  },
});
</script>

<style scoped>
.csd-backdrop {
  position: fixed; inset: 0; z-index: 97; display: grid; place-items: center;
  padding: 24px; background: var(--backdrop, rgba(20,16,30,.44));
}
.csd {
  width: min(1080px, 100%); max-height: min(800px, 100%); display: flex; flex-direction: column;
  gap: 10px; padding: 16px; border: 1px solid var(--line); border-radius: 18px;
  background: var(--card); box-shadow: var(--shadow-lift);
}
.csd-head, .csd-head > div, .csd-source-head { display: flex; align-items: center; gap: 8px; }
.csd-head { font-size: 13px; }
.csd-head > div { flex: 1; }
.csd-head > span { color: var(--ink-faint); font-size: 11px; }
.csd-head button, .csd-source-head button {
  border: 0; background: transparent; color: var(--ink-soft); cursor: pointer; padding: 3px 7px;
}
.csd-spark { color: var(--lavender-deep); }
.csd-hint { margin: 0; color: var(--ink-faint); font-size: 11px; }
.csd-grid {
  flex: 1; min-height: 0; overflow: auto; display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 10px;
  align-items: start;
}
.csd-grid article {
  min-width: 0; padding: 12px; border: 1px solid var(--line);
  border-radius: 12px; background: var(--panel);
}
.csd-source-head { min-width: 0; font-size: 12px; font-weight: 800; }
.csd-source-head > span:nth-child(2) {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.csd-num {
  display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%;
  background: var(--lavender-soft); color: var(--lavender-deep); font-size: 11px;
}
.csd-prompt {
  margin: 10px 0; padding: 8px 10px; border-radius: 8px; background: var(--primary-soft);
  color: var(--primary-deep); font-size: 11.5px; line-height: 1.6;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.csd-reply { max-height: 340px; overflow: auto; font-size: 12px; line-height: 1.7; }
.csd-empty { color: var(--ink-faint); font-size: 12px; }
.csd-copy, .csd-foot button {
  border: 1px solid var(--line); border-radius: 999px; padding: 4px 11px;
  background: var(--card); color: var(--ink-soft); font-size: 11px; font-weight: 700; cursor: pointer;
}
.csd-foot { display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid var(--line); }
.csd-foot .csd-summarize { background: var(--primary); border-color: var(--primary); color: white; }
@media (max-width: 600px) {
  .csd-backdrop { padding: 0; }
  .csd { width: 100%; height: 100%; max-height: 100%; border-radius: 0; border: 0; }
}
</style>
