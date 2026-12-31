<template>
  <div class="selection-toolbar" role="toolbar" :aria-label="t('canvas.multiSelect')" @mousedown.stop @wheel.stop>
      <button type="button" class="selection-browse" :aria-pressed="!store.digestPicking" :title="t('canvas.digestHint')" @click="cancelDigestPicks">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="m3 2 9 6-4 1.2L6.5 13 3 2Z" stroke-linejoin="round" />
        </svg>{{ t("canvas.browse") }}
      </button>
      <button type="button" class="selection-mode" :aria-pressed="store.digestPicking" @click="beginDigestPicks">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <rect x="2" y="2" width="12" height="12" rx="3" stroke-dasharray="3 2" />
          <path d="m5 8 2 2 4-4" />
        </svg>{{ t("canvas.multiSelect") }}
      </button>
      <span class="selection-divider"></span>
      <button type="button" class="selection-count" :aria-expanded="listOpen" @click="listOpen = !listOpen">
        <b>{{ store.digestPicks.length }}</b>{{ t("canvas.digestPickCount", { n: store.digestPicks.length }) }}
      </button>
      <template v-if="store.digestPicks.length">
        <button type="button" :title="t('canvas.digestCompareTitle')" @click="compare()"><span aria-hidden="true">⇄</span>{{ t("canvas.digestCompare") }}</button>
        <button type="button" @click="copyPicks"><span aria-hidden="true">⧉</span>{{ t("canvas.digestCopy") }}</button>
        <button type="button" class="selection-primary" @click="summarize"><span aria-hidden="true">✦</span>{{ t("canvas.digestPickStart") }}</button>
        <button type="button" class="selection-clear" @click="clearDigestPicks">{{ t("canvas.digestClear") }}</button>
      </template>
      <template v-else>
        <span class="selection-hint">{{ t("canvas.digestHint") }}</span>
        <button type="button" @click="selectAll">{{ t("canvas.digestAll") }}</button>
      </template>
      <button type="button" class="selection-close" :title="t('canvas.digestExit')" :aria-label="t('canvas.digestExit')" @click="cancelDigestPicks">✕</button>
      <Transition name="selection-pop">
        <div v-if="listOpen && store.digestPicks.length" class="selection-list">
          <button v-for="(pick, index) in store.digestPicks" :key="pick.selectedTurnId ?? pick.sessionId" type="button" @click="visit(pick)">
            <b>{{ index + 1 }}</b><span>{{ pick.title }}</span><span @click.stop="remove(pick)" role="button" :aria-label="t('canvas.digestRemove')">✕</span>
          </button>
        </div>
      </Transition>
    </div>
  <SelectionCompare ref="compareDialog" @summarize="setDigestDialogOpen(true)" />
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { dt } from "../digest-i18n";
import { flashNotice } from "../files";
import { t } from "../i18n";
import type { DigestStoryPick } from "../state";
import {
  beginDigestPicks,
  cancelDigestPicks,
  clearDigestPicks,
  MAX_DIGEST_STORIES,
  openDigestSource,
  pickedTurns,
  setDigestDialogOpen,
  store,
  toggleDigestPick,
} from "../state";
import SelectionCompare from "./selection-compare.vue";

const emit = defineEmits<{ "select-all": [] }>();
const listOpen = ref(false);
const compareDialog = ref<{ show: (value: boolean) => void } | null>(null);
const picks = computed(() => store.digestPicks);
function remove(pick: DigestStoryPick): void {
  toggleDigestPick(pick.sessionId, pick.selectedTurnId);
}
function visit(pick: DigestStoryPick): void {
  listOpen.value = false;
  void openDigestSource({ sessionId: pick.sessionId, turnMessageId: pick.selectedTurnId });
}
function compare(): void {
  compareDialog.value?.show(true);
}
async function copyPicks(): Promise<void> {
  const text = pickedTurns.value
    .map((turn, index) =>
      [
        `## ${index + 1}. ${picks.value[index]?.title ?? turn.title}`,
        turn.prompt ? `### ${dt("prompt")}\n${turn.prompt}` : "",
        `### ${dt("answer")}\n${turn.reply || t("cmp.noText")}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n---\n\n");
  try {
    await navigator.clipboard.writeText(text);
    flashNotice(t("msg.copied"));
  } catch {
    flashNotice(t("files.copyFailed"));
  }
}
function summarize(): void {
  setDigestDialogOpen(true);
}
function selectAll(): void {
  listOpen.value = false;
  emit("select-all");
}
</script>

<style scoped>
.selection-toolbar {
  position: absolute; z-index: 40; left: 50%; bottom: 18px; transform: translateX(-50%);
  display: flex; align-items: center; gap: 3px; max-width: calc(100% - 24px);
  padding: 6px; border: 1px solid var(--primary-border); border-radius: 999px;
  background: var(--glass-strong); box-shadow: var(--shadow-lift); backdrop-filter: blur(14px);
  font-size: 11.5px; color: var(--ink-soft);
}
.selection-toolbar > button {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  border: 1px solid transparent; border-radius: 999px; background: transparent;
  padding: 6px 10px; color: inherit; font-size: 11.5px; font-weight: 700;
  cursor: pointer; white-space: nowrap;
}
.selection-toolbar > button:hover { background: var(--primary-soft); color: var(--primary-deep); }
.selection-toolbar > .selection-browse, .selection-toolbar > .selection-mode { padding-left: 8px; padding-right: 8px; }
.selection-toolbar > .selection-mode[aria-pressed="true"], .selection-toolbar > .selection-browse[aria-pressed="true"] {
  color: var(--primary-deep); background: var(--primary-soft); border-color: var(--primary-border);
}
.selection-divider { width: 1px; height: 18px; background: var(--line); margin: 0 2px; }
.selection-toolbar .selection-count { color: var(--primary-deep); }
.selection-count b { display: grid; place-items: center; width: 19px; height: 19px; border-radius: 50%; background: var(--primary); color: white; font-size: 10px; }
.selection-toolbar .selection-primary { background: var(--primary); border-color: var(--primary); color: white; }
.selection-toolbar .selection-primary:hover { background: var(--primary-deep); color: white; }
.selection-toolbar .selection-clear { color: var(--ink-faint); }
.selection-hint { color: var(--ink-faint); padding: 0 5px; white-space: nowrap; }
.selection-toolbar .selection-close { padding: 5px 8px; color: var(--ink-faint); font-size: 13px; }
.selection-list {
  position: absolute; bottom: calc(100% + 9px); left: 0; width: min(340px, calc(100% - 12px));
  max-height: min(300px, 50vh); overflow-y: auto; padding: 5px;
  background: var(--card); border: 1px solid var(--line); border-radius: 13px; box-shadow: var(--shadow-lift);
}
.selection-list > button { display: flex; align-items: center; gap: 7px; width: 100%; padding: 7px; border: 0; border-radius: 8px; background: transparent; color: var(--ink-soft); font-size: 11px; text-align: left; cursor: pointer; }
.selection-list > button:hover { background: var(--primary-soft); }
.selection-list b { color: var(--primary-deep); }
.selection-list span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.selection-list span[role="button"] { font-style: normal; padding: 2px 5px; }
.selection-pop-enter-active, .selection-pop-leave-active { transition: opacity .15s, transform .15s; }
.selection-pop-enter-from, .selection-pop-leave-to { opacity: 0; transform: translateY(5px); }
@container (max-width: 800px) {
  .selection-toolbar { width: calc(100% - 24px); flex-wrap: wrap; border-radius: 16px; justify-content: center; bottom: 10px; }
  .selection-hint { display: none; }
}
@container (max-width: 480px) {
  .selection-toolbar > button { font-size: 10.5px; padding: 5px 7px; }
  .selection-toolbar > .selection-browse { font-size: 0; gap: 0; }
}
</style>
