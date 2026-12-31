<template>
  <Teleport to="body">
    <div v-if="store.digestDialogOpen" class="cs-backdrop" @mousedown.self="close">
      <section class="cs" role="dialog" aria-modal="true" :aria-label="dt('title')" @mousedown.stop @keydown.esc.stop.prevent="close">
        <header class="cs-head">
          <span class="cs-spark">✦</span>
          <div><strong>{{ dt('title') }}</strong><p>{{ canvasMode ? dt('canvasHint') : dt('storyHint') }}</p></div>
          <span class="cs-count">{{ selectionCount }} / {{ max }}</span>
          <button type="button" class="cs-close" :aria-label="t('settings.close')" @click="close">✕</button>
        </header>
        <div class="cs-sources" :aria-label="dt('sources')">
          <span v-for="(pick, index) in picks" :key="sourceKey(pick)" :title="pick.title">
            <b>{{ index + 1 }}</b>{{ pick.title }}
          </span>
          <span v-if="!selectionCount" class="cs-empty">{{ canvasMode ? dt('noSources') : dt('noStories') }}</span>
        </div>
        <p v-if="!canvasMode" class="cs-hint">{{ dt('storyHint') }}</p>
        <div v-if="!canvasMode" class="cs-story-list">
          <button v-for="option in options" :key="option.tabId" type="button"
            :class="{on: isPicked(option.tabId)}" :disabled="!isPicked(option.tabId) && selectionCount >= max"
            @click="toggle(option.tabId)"
          >
            <span class="cs-story-num">{{ orderOf(option.tabId) || '·' }}</span>
            <span><strong>{{ option.title }}</strong><small v-if="subOf(option)">{{ subOf(option) }}</small></span>
          </button>
          <p v-if="!options.length" class="cs-empty">{{ dt('empty') }}</p>
        </div>
        <div class="cs-scope">
          <span>{{ dt('scopeLabel') }}</span>
          <div class="cs-segment">
            <button type="button" :class="{on: scope==='turn'}" :aria-pressed="scope==='turn'" @click="scope='turn'">{{ dt('scopeTurn') }}</button>
            <button type="button" :class="{on: scope==='context'}" :aria-pressed="scope==='context'" @click="scope='context'">{{ dt('scopeContext') }}</button>
            <button v-if="!canvasMode" type="button" :class="{on: scope==='story'}" :aria-pressed="scope==='story'" @click="scope='story'">{{ dt('scopeStory') }}</button>
          </div>
          <small>{{ scope === 'context' ? dt('contextHint') : scope === 'story' ? dt('scopeStoryHint') : dt('scopeTurnHint') }}</small>
        </div>
        <div class="cs-methods" role="group" :aria-label="dt('methodLabel')">
          <button v-for="method in methods" :key="method.id" type="button"
            :class="{on: mode===method.id}" :aria-pressed="mode===method.id"
            :title="method.hint" @click="mode=method.id"
          ><span aria-hidden="true">{{ method.icon }}</span>{{ method.label }}</button>
        </div>
        <label class="cs-instructions">
          <span>{{ mode === 'custom' ? dt('instructionsRequired') : dt('instructions') }}</span>
          <textarea v-model="instructions" rows="3" maxlength="2000"
            :placeholder="dt('instructionsPlaceholder')" @keydown.esc.stop="close"
          ></textarea>
          <small>{{ mode === 'custom' ? dt('customHint') : dt('instructionsHint') }}</small>
        </label>
        <div class="cs-model">
          <span>{{ dt('summaryModel') }}</span>
          <ModelPicker :model-value="model" :models="store.models" :favorite-models="store.favoriteModels"
            :recent-models="store.recentModels" :title="dt('summaryModel')"
            @update:model-value="model=$event" @toggle-favorite="toggleFavorite"
          />
        </div>
        <div class="cs-length">
          <span>{{ dt('lengthLabel') }}</span>
          <div class="cs-segment">
            <button type="button" :class="{on: length==='brief'}" :aria-pressed="length==='brief'" @click="length='brief'">{{ dt('lengthBrief') }}</button>
            <button type="button" :class="{on: length==='standard'}" :aria-pressed="length==='standard'" @click="length='standard'">{{ dt('lengthStandard') }}</button>
          </div>
        </div>
        <footer class="cs-foot">
          <span>{{ dt('destination', {title: destination}) }}</span>
          <button type="button" @click="close">{{ dt('cancel') }}</button>
          <button type="button" class="cs-start" :disabled="!canStart" @click="start">{{ dt('start') }}</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DigestScope } from "../../../shared/digest-types";
import type { ModelChoice } from "../../../shared/types";
import { dt } from "../digest-i18n";
import { t } from "../i18n";
import {
  defaultDigestModel,
  digestStoryOptions,
  MAX_DIGEST_STORIES,
  setDigestDialogOpen,
  startDigest,
  store,
  toggleFavoriteModel,
} from "../state";
import ModelPicker from "./model-picker.vue";

const model = ref<ModelChoice | null>(null);
const length = ref<"brief" | "standard">("standard");
const scope = ref<DigestScope>("turn");
const mode = ref<"synthesize" | "verify" | "compare" | "custom">("synthesize");
const instructions = ref("");
const picked = ref<string[]>([]);
const running = ref(false);
let dialogEpoch = 0;
const max = MAX_DIGEST_STORIES;
const options = computed(() => digestStoryOptions.value);
const picks = computed(() => store.digestPicks);
const canvasMode = computed(() => store.digestPicking);
const selectionCount = computed(() =>
  canvasMode.value ? picks.value.length : picked.value.length,
);
const canStart = computed(
  () =>
    selectionCount.value > 0 &&
    !running.value &&
    (mode.value !== "custom" || instructions.value.trim().length > 0),
);
const destination = computed(() =>
  // The digest is hosted on the FIRST pick, in pick order — not on whichever
  // picked story happens to sit leftmost in the tab strip.
  canvasMode.value
    ? (picks.value[0]?.title ?? "")
    : (digestStoryOptions.value.find((o) => o.tabId === picked.value[0])?.title ?? ""),
);
const methods = computed(() => [
  { id: "synthesize" as const, icon: "✧", label: dt("synthesize"), hint: dt("synthesizeHint") },
  { id: "verify" as const, icon: "⌖", label: dt("verify"), hint: dt("verifyHint") },
  { id: "compare" as const, icon: "⇄", label: dt("compare"), hint: dt("compareHint") },
  { id: "custom" as const, icon: "✎", label: dt("custom"), hint: dt("customHint") },
]);
function sourceKey(pick: (typeof picks.value)[number]): string {
  return pick.selectedTurnId ?? `${pick.sessionId}:${pick.storyRootId}`;
}
function close(): void {
  setDigestDialogOpen(false);
}
function toggleFavorite(choice: ModelChoice): void {
  void toggleFavoriteModel(choice);
}
function isPicked(id: string): boolean {
  return picked.value.includes(id);
}
function toggle(id: string): void {
  if (isPicked(id)) picked.value = picked.value.filter((item) => item !== id);
  else if (picked.value.length < max) picked.value = [...picked.value, id];
}
function orderOf(id: string): number {
  return picked.value.indexOf(id) + 1;
}
function subOf(option: (typeof options.value)[number]): string {
  const tip = store.sessions.find((session) => session.id === option.sessionId);
  return tip && tip.title !== option.title ? tip.title : "";
}
watch(
  () => store.digestDialogOpen,
  (isOpen, _wasOpen, onCleanup) => {
    dialogEpoch += 1;
    if (!isOpen) {
      // The summary runs on after the dialog closes; a later visit starts fresh.
      picked.value = [];
      running.value = false;
      return;
    }
    picked.value = [];
    running.value = false;
    model.value = defaultDigestModel.value;
    scope.value = canvasMode.value ? "context" : "story";
    // Requirements belong to the summary they were typed for: one
    // selection's instructions — and the custom mode that needs them —
    // never travel to the next selection, which may be another project's.
    mode.value = "synthesize";
    instructions.value = "";
    // Esc closes from wherever focus is — the trigger button stays focused.
    window.addEventListener("keydown", onKeydown);
    onCleanup(() => window.removeEventListener("keydown", onKeydown));
  },
);
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  setDigestDialogOpen(false);
}
async function start(): Promise<void> {
  if (!canStart.value) return;
  const stories = canvasMode.value
    ? picks.value.map((p) => ({ ...p }))
    : picked.value.flatMap((id) => {
        const option = digestStoryOptions.value.find((item) => item.tabId === id);
        return option
          ? [
              {
                storyRootId: option.storyRootId,
                sessionId: option.sessionId,
                selectedTurnId: option.selectedTurnId,
                title: option.title,
              },
            ]
          : [];
      });
  if (!stories.length) return;
  const epoch = dialogEpoch;
  running.value = true;
  try {
    await startDigest({
      stories,
      scope: scope.value,
      model: model.value,
      length: length.value,
      method: mode.value,
      instructions: instructions.value,
    });
  } finally {
    if (epoch === dialogEpoch) running.value = false;
  }
}
</script>

<style scoped>
.cs-backdrop { position: fixed; inset: 0; z-index: 97; display: grid; place-items: center; padding: 24px; background: var(--backdrop, rgba(20,16,30,.44)); }
.cs {
  display: flex; flex-direction: column; gap: 12px; width: min(590px, 100%); max-height: 100%; overflow-y: auto;
  padding: 18px; border: 1px solid var(--line); border-radius: 18px; background: var(--card); box-shadow: var(--shadow-lift);
}
.cs-head { display: flex; align-items: center; gap: 10px; }
.cs-head > div { flex: 1; min-width: 0; }
.cs-head strong { font-size: 15px; }
.cs-head p { margin: 3px 0 0; font-size: 11px; color: var(--ink-faint); }
.cs-spark { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 11px; background: var(--lavender-soft); color: var(--lavender-deep); font-size: 20px; }
.cs-count { color: var(--ink-faint); font-size: 11px; white-space: nowrap; }
.cs-close { border: 0; background: transparent; color: var(--ink-faint); font-size: 15px; cursor: pointer; padding: 4px; }
.cs-sources { display: flex; flex-wrap: wrap; gap: 5px; max-height: 100px; overflow-y: auto; }
.cs-sources > span { display: inline-flex; align-items: center; gap: 5px; max-width: 220px; padding: 4px 8px; border: 1px solid var(--line); border-radius: 999px; color: var(--ink-soft); font-size: 10.5px; }
.cs-sources b { color: var(--lavender-deep); }
.cs-empty { color: var(--ink-faint) !important; }
.cs-story-list { display: flex; flex-direction: column; gap: 4px; max-height: 130px; overflow-y: auto; }
.cs-story-list > button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); color: var(--ink-soft); text-align: left; cursor: pointer; }
.cs-story-list > button.on { border-color: var(--primary-border); background: var(--primary-soft); color: var(--primary-deep); }
.cs-story-list > button:disabled { opacity: .5; cursor: not-allowed; }
.cs-story-list > button > span:last-child { min-width: 0; }
.cs-story-list strong, .cs-story-list small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-story-list strong { font-size: 11.5px; }
.cs-story-list small { color: var(--ink-faint); font-size: 10px; font-weight: 400; }
.cs-story-num { display: grid; place-items: center; flex: 0 0 20px; width: 20px; height: 20px; border-radius: 50%; background: var(--card); font-size: 10px; font-weight: 800; }
.cs-scope, .cs-model, .cs-length { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 11.5px; }
.cs-scope > span, .cs-model > span, .cs-length > span { min-width: 58px; color: var(--ink-faint); font-weight: 700; }
.cs-scope small { flex-basis: 100%; color: var(--ink-faint); font-size: 10.5px; padding-left: 66px; }
.cs-segment { display: flex; gap: 3px; padding: 3px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); }
.cs-segment button, .cs-methods button { border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--ink-soft); font-size: 11px; font-weight: 700; cursor: pointer; padding: 4px 10px; }
.cs-segment button.on { background: var(--primary-soft); border-color: var(--primary-border); color: var(--primary-deep); }
.cs-methods { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.cs-methods button { display: flex; align-items: center; justify-content: center; gap: 5px; padding: 8px 5px; border: 1px solid var(--line); border-radius: 10px; }
.cs-methods button span { font-size: 14px; }
.cs-methods button.on { border-color: var(--lavender); background: var(--lavender-soft); color: var(--lavender-deep); }
.cs-instructions { display: flex; flex-direction: column; gap: 5px; font-size: 11px; font-weight: 700; color: var(--ink-soft); }
.cs-instructions small { color: var(--ink-faint); font-size: 10.5px; font-weight: 400; }
.cs-instructions textarea { width: 100%; resize: vertical; padding: 9px 10px; border: 1px solid var(--line); border-radius: 10px; outline: none; background: var(--panel); color: var(--ink); font: inherit; font-weight: 400; line-height: 1.6; }
.cs-instructions textarea:focus { border-color: var(--primary-border); box-shadow: 0 0 0 3px var(--primary-soft); }
.cs-model { justify-content: space-between; }
.cs-foot { display: flex; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid var(--line); }
.cs-foot > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-faint); font-size: 10.5px; }
.cs-foot button { border: 1px solid var(--line); border-radius: 999px; background: var(--card); color: var(--ink-soft); font-size: 11.5px; font-weight: 700; padding: 5px 12px; cursor: pointer; }
.cs-foot .cs-start { background: var(--primary); border-color: var(--primary); color: white; }
.cs-foot button:disabled { opacity: .5; cursor: not-allowed; }
@media (max-width: 520px) {
  .cs-backdrop { padding: 0; }
  .cs { width: 100%; height: 100%; max-height: 100%; border-radius: 0; }
  .cs-methods { grid-template-columns: repeat(2, 1fr); }
  .cs-scope small { padding-left: 0; }
}
</style>
