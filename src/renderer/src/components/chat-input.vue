<template>
  <form
    class="chat-input"
    :class="{ dragging: dragOver }"
    @submit.prevent="submit"
    @dragover.prevent="onDragOver"
    @dragleave="dragOver = false"
    @drop.prevent="onDrop"
  >
    <div class="chat-input-head">
      <span
        v-if="contextMeter"
        class="ctx-meter"
        :class="contextMeter.level"
        :title="contextMeter.title"
      >
        <span class="ctx-bar"><span class="ctx-fill" :style="{ width: contextMeter.width }"></span></span>
        <span class="ctx-pct">{{ contextMeter.pct }}</span>
        <span class="ctx-count">{{ contextMeter.count }}</span>
        <button
          v-if="canCompress"
          type="button"
          class="ctx-compress"
          :title="t('input.compressTitle')"
          @click.stop="emit('compress')"
        >⇲</button>
      </span>
      <input
        ref="fileInputEl"
        type="file"
        multiple
        hidden
        :accept="ATTACHMENT_ACCEPT"
        @change="onFilePicked"
      />
      <button
        v-if="allowAttachments"
        type="button"
        class="attach"
        :title="t('input.attachTitle')"
        @click="fileInputEl?.click()"
      >
        📎
      </button>
      <button
        type="button"
        class="preview"
        :class="{ on: previewing }"
        :title="previewing ? t('input.backToEdit') : t('input.previewTitle')"
        @click="togglePreview"
        >{{ previewing ? t("input.edit") : t("input.preview") }}</button>
      <button
        type="button"
        v-if="canUseParallelModels"
        class="parallel-toggle"
        :class="{ on: parallelMode }"
        :disabled="busy"
        :aria-pressed="parallelMode"
        @click="toggleParallelMode"
      >⇄ {{ t("input.parallelMode") }}</button>
    </div>
    <fieldset v-if="parallelMode && canUseParallelModels" class="parallel-panel parallel-composer" :disabled="busy">
      <div class="parallel-target-list">
        <span v-for="(choice, index) in parallelModels" :key="modelKey(choice)" class="parallel-model-chip">
          <button
            type="button"
            class="parallel-target-settings"
            :title="t('input.parallelModelSettings')"
            :aria-expanded="editingTarget === index"
            @click="editingTarget = editingTarget === index ? null : index"
          >
            <span class="parallel-model-index">{{ index + 1 }}</span>
            <span class="parallel-model-name" :title="modelLabel(choice)">{{ modelLabel(choice) }}</span>
            <span class="parallel-target-variant">{{ choice?.variant || t('input.parallelDefaultVariant') }}</span>
          </button>
          <button
            v-if="parallelModels.length > 1"
            type="button"
            :title="t('input.parallelRemoveModel')"
            @click="removeParallelModel(index)"
          >×</button>
        </span>
        <button
          v-if="parallelModels.length < MAX_PARALLEL_TARGETS"
          type="button"
          class="parallel-add-model"
          :aria-expanded="modelDialogOpen"
          @click="modelDialogOpen = true"
        >＋ {{ t("input.parallelAddModel") }}</button>
      </div>
      <div v-if="editingTarget !== null && !busy" class="parallel-target-options">
        <span>{{ modelLabel(parallelModels[editingTarget] ?? null) }}</span>
        <VariantPicker
          :model="parallelModels[editingTarget] ?? null"
          :models="models"
          @select="setParallelVariant(editingTarget, $event)"
        />
      </div>
      <button
        type="button"
        class="parallel-summary-entry"
        :aria-expanded="summaryOptionsOpen"
        @click="summaryOptionsOpen = !summaryOptionsOpen"
      >
        <span class="parallel-summary-current" :title="modelLabel(summaryModel)">
          ✦ {{ t("input.parallelSummaryWith") }} · {{ modelLabel(summaryModel) }} · {{ summaryLengthLabel }}
        </span>
        <span>{{ t("input.parallelSummarySettings") }} {{ summaryOptionsOpen ? "▴" : "▾" }}</span>
      </button>
      <div v-if="summaryOptionsOpen && !busy" class="parallel-summary-options">
        <ModelPicker
          :model-value="summaryModel"
          :models="models"
          :favorite-models="favoriteModels"
          :recent-models="recentModels"
          :title="t('input.parallelSummaryWith')"
          @update:model-value="setSummaryModel"
          @toggle-favorite="$emit('toggle-favorite', $event)"
        />
        <span class="parallel-summary-label">{{ t("input.parallelSummaryLength") }}</span>
        <button type="button" :class="{ on: summaryLength === 'brief' }" @click="setSummaryLength('brief')">{{ t("input.parallelBrief") }}</button>
        <button type="button" :class="{ on: summaryLength === 'standard' }" @click="setSummaryLength('standard')">{{ t("input.parallelStandard") }}</button>
        <button type="button" :class="{ on: summaryLength === 'none' }" @click="setSummaryLength('none')">{{ t("input.parallelNone") }}</button>
        <p v-if="summaryLength === 'none'" class="parallel-summary-note">{{ t("input.parallelNoneHint") }}</p>
      </div>
    </fieldset>
    <ParallelModelDialog
      v-model:open="modelDialogOpen"
      :models="models"
      :favorite-models="favoriteModels"
      :recent-models="recentModels"
      :max="MAX_PARALLEL_TARGETS"
      :targets="parallelModels"
      @update:targets="parallelModels = $event"
      @toggle-favorite="$emit('toggle-favorite', $event)"
    />
    <div v-if="attachments.length > 0 || notice" class="chat-input-atts">
      <span v-for="a in attachments" :key="a.id" class="att-chip">
        <button
          v-if="a.mime.startsWith('image/')"
          type="button"
          class="att-open"
          :title="t('attachments.preview')"
          @click="openLocalAttachmentPreview(a.name, a.dataUrl)"
        >
          <img :src="a.dataUrl" class="att-thumb" alt="" />
          <span class="att-name">{{ a.name }}</span>
        </button>
        <template v-else>
          <span class="att-ico">📎</span>
          <span class="att-name" :title="a.name">{{ a.name }}</span>
        </template>
        <button type="button" class="att-x" :title="t('input.remove')" @click="removeAttachment(a.id)">✕</button>
      </span>
      <span v-if="notice" class="att-notice">{{ notice }}</span>
    </div>
    <textarea
      v-if="!previewing"
      ref="textareaEl"
      v-model="text"
      :placeholder="inputPlaceholder"
      rows="2"
      @keydown.enter.exact="onEnterKey"
      @keydown.tab.prevent="onTabKey"
      @paste="onPaste"
    ></textarea>
    <div v-else class="chat-input-preview">
      <MarkdownView v-if="text.trim()" :source="text" user />
      <p v-else class="chat-input-preview-empty">{{ t("input.previewEmpty") }}</p>
    </div>
    <!-- A queued prompt the backend refused parks the queue right here until
         the user decides; nothing re-sends it on its own. -->
    <div v-if="queueFailure" class="queue-failure" role="status">
      <span class="queue-failure-text">{{
        t("input.queueFailed", { text: queueFailure.text, error: queueFailure.error })
      }}</span>
      <button type="button" class="queue-retry" @click="emit('retry-queued')">
        {{ t("input.queueRetry") }}
      </button>
      <button type="button" class="queue-drop" @click="emit('drop-queued')">
        {{ t("input.queueDrop") }}
      </button>
    </div>
    <div class="chat-input-foot">
      <template v-if="!parallelMode">
      <ModelPicker
        :model-value="model"
        :models="models"
        :favorite-models="favoriteModels"
        :recent-models="recentModels"
        :title="t('input.modelTitle')"
        @update:model-value="onModelPicked"
        @toggle-favorite="$emit('toggle-favorite', $event)"
      />
      <VariantPicker :model="model" :models="models" @select="onVariantPicked" />
      </template>
      <span v-else class="parallel-send-hint">{{ t("input.parallelSendCount", { n: parallelModels.length }) }}</span>
      <button
        v-if="!running"
        type="submit"
        class="send"
        :disabled="!text.trim() || busy || attachmentsReading || (parallelMode && parallelModels.length < 2)"
        :title="parallelMode && parallelModels.length < 2 ? t('input.parallelNeedTwo') : undefined"
        >{{ parallelMode ? t("input.parallelSend", { n: parallelModels.length }) : t("input.send") }}</button>
      <!--
        While a run is in flight the composer stays usable: a plain send joins
        the queue behind it, and ⇢ replaces what the agent is doing right now.
        Two explicit actions, so "add to this turn's work" and "stop and do
        this instead" never have to be inferred from one button.
      -->
      <template v-else>
        <button
          type="submit"
          class="send queue"
          :disabled="!text.trim() || attachmentsReading || (parallelMode && parallelModels.length < 2)"
          :title="t('input.queueTitle')"
          >{{ queuedCount > 0 ? t("input.queueMore", { n: queuedCount }) : t("input.queue") }}</button>
        <button
          type="button"
          class="interrupt"
          :disabled="!text.trim() || attachmentsReading || (parallelMode && parallelModels.length < 2)"
          :title="t('input.interruptTitle')"
          @click="interrupt"
        >{{ t("input.interrupt") }}</button>
        <button type="button" class="abort" @click="$emit('abort')">{{ t("input.stop") }}</button>
      </template>
    </div>
    <!-- Why the send button is inert, said where the user is looking: the
         button's title alone is easy to miss behind a disabled control. -->
    <p v-if="parallelMode && parallelModels.length < 2" class="parallel-need-two" role="status">
      {{ t("input.parallelNeedTwo") }}
    </p>
  </form>
</template>

<script lang="ts">
import type { DraftAttachment } from "../attachments";

interface PaneDraft {
  text: string;
  attachments: DraftAttachment[];
  previewing: boolean;
}

/**
 * Right-pane drafts belong to a backend/session, not to the mounted input: the
 * composer unmounts whenever the pane shows a comparison or no session at all,
 * and a map owned by the instance took every parked draft with it.
 */
const paneDrafts = new Map<string, PaneDraft>();
const PANE_DRAFT_CAP = 32;
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from "vue";
import { ATTACHMENT_ACCEPT } from "../../../shared/attachment-kinds";
import type { BackendId } from "../../../shared/backend";
import type {
  ModelChoice,
  ModelOption,
  ParallelSummaryLength,
  PromptAttachment,
} from "../../../shared/types";
import { openLocalAttachmentPreview } from "../attachment-preview";
import { readAttachmentsBound, toPromptAttachments } from "../attachments";
import type { ContextUsage } from "../context-usage";
import { type ArrivingItem, splitArrivingItems } from "../drop-split";
import { formatTokenCount } from "../format";
import { t } from "../i18n";
import {
  indentLines,
  looksLikeCode,
  outdentLines,
  type TextEdit,
  wrapCodeFence,
} from "../input-editing";
import { MAX_PARALLEL_TARGETS, settings } from "../settings";
import type { ParallelSummarySettings } from "../state";
import { defaultParallelTargets } from "../state";
import { MarkdownView } from "./markdown-view";
import ModelPicker from "./model-picker.vue";
import ParallelModelDialog from "./parallel-model-dialog.vue";
import VariantPicker from "./variant-picker.vue";

const props = withDefaults(
  defineProps<{
    running: boolean;
    /** Return false when refused so this composer can retain its draft. */
    send: (text: string, attachments: PromptAttachment[]) => Promise<boolean>;
    /** Return false when abort/send is refused so the draft remains editable. */
    interrupt: (text: string, attachments: PromptAttachment[]) => Promise<boolean>;
    /** Prompts already waiting behind the running turn (drives the button's count). */
    queuedCount?: number;
    parallelSending?: boolean;
    sendParallel?: (
      text: string,
      attachments: PromptAttachment[],
      targets: readonly (ModelChoice | null)[],
      summary: ParallelSummarySettings,
    ) => Promise<boolean>;
    backend: BackendId;
    model: ModelChoice | null;
    models: readonly ModelOption[];
    /** Backend capability gate: a backend that takes no attachments at all. */
    allowAttachments?: boolean;
    /** Hide parallel prompting when the backend cannot select models. */
    allowModelPicker?: boolean;
    /** Starred models for the picker's Favorites group. */
    favoriteModels?: readonly ModelChoice[];
    /** Recent hand-picked models for the picker's Recent group. */
    recentModels?: readonly ModelChoice[];
    /** Session context budget for the head-row meter; null hides it. */
    context?: ContextUsage | null;
    /** Backend capability gate: show the meter's compress button only where summarize exists. */
    canCompress?: boolean;
    /** The session this composer targets; null = the context has no session. */
    sessionId?: string | null;
    /** The queued prompt the backend refused, holding this session's queue. */
    queueFailure?: { text: string; error: string } | null;
  }>(),
  {
    allowAttachments: true,
    allowModelPicker: true,
    favoriteModels: () => [],
    recentModels: () => [],
    context: null,
    canCompress: false,
    parallelSending: false,
    queuedCount: 0,
    sessionId: null,
    queueFailure: null,
  },
);
const emit = defineEmits<{
  abort: [];
  "retry-queued": [];
  "drop-queued": [];
  "set-model": [model: ModelChoice | null];
  "toggle-favorite": [model: ModelChoice];
  compress: [];
}>();

const text = ref("");
const textareaEl = ref<HTMLTextAreaElement | null>(null);
const fileInputEl = ref<HTMLInputElement | null>(null);
const attachments = ref<DraftAttachment[]>([]);
const pendingAttachmentReads = ref<Record<string, number>>({});
const dragOver = ref(false);
const notice = ref("");
const previewing = ref(false);
const parallelMode = ref(false);
const parallelModels = ref<(ModelChoice | null)[]>([]);
const modelDialogOpen = ref(false);
const summaryOptionsOpen = ref(false);
const summaryModel = ref<ModelChoice | null>(null);
const editingTarget = ref<number | null>(null);
const summaryLength = ref<ParallelSummaryLength>("brief");
let noticeTimer: ReturnType<typeof setTimeout> | null = null;

/** The parked drafts themselves live in the module-level `paneDrafts` map. */
function composerKey(backend: BackendId, sessionId: string | null): string | null {
  return sessionId ? `${backend}:${sessionId}` : null;
}
function attachmentTargetKey(backend: BackendId, sessionId: string | null): string {
  return `${backend}:${sessionId ?? ""}`;
}
const activeAttachmentTargetKey = computed(() =>
  attachmentTargetKey(props.backend, props.sessionId),
);
const attachmentsReading = computed(
  () => (pendingAttachmentReads.value[activeAttachmentTargetKey.value] ?? 0) > 0,
);
function changePendingAttachmentReads(key: string, delta: number): void {
  const count = (pendingAttachmentReads.value[key] ?? 0) + delta;
  const next = { ...pendingAttachmentReads.value };
  if (count > 0) next[key] = count;
  else delete next[key];
  pendingAttachmentReads.value = next;
}
// Null until the immediate watcher below runs: it must restore this target's
// parked draft, not save the still-empty composer over it first.
let activeComposerKey: string | null = null;
function savePaneDraft(key: string | null): void {
  if (!key) return;
  if (text.value === "" && attachments.value.length === 0 && !previewing.value) {
    paneDrafts.delete(key);
    return;
  }
  paneDrafts.delete(key);
  paneDrafts.set(key, {
    text: text.value,
    attachments: attachments.value.map((attachment) => ({ ...attachment })),
    previewing: previewing.value,
  });
  while (paneDrafts.size > PANE_DRAFT_CAP) {
    const oldest = paneDrafts.keys().next().value;
    if (oldest === undefined) break;
    paneDrafts.delete(oldest);
  }
}
function restorePaneDraft(key: string | null): void {
  const parked = key ? paneDrafts.get(key) : undefined;
  text.value = parked?.text ?? "";
  attachments.value = parked?.attachments.map((attachment) => ({ ...attachment })) ?? [];
  previewing.value = parked?.previewing ?? false;
}

watch(
  () => [props.backend, props.sessionId] as const,
  ([backend, sessionId]) => {
    savePaneDraft(activeComposerKey);
    activeComposerKey = composerKey(backend, sessionId);
    restorePaneDraft(activeComposerKey);
  },
  { immediate: true, flush: "sync" },
);
watch([text, attachments, previewing], () => savePaneDraft(activeComposerKey), { deep: true });
onBeforeUnmount(() => savePaneDraft(activeComposerKey));

const busy = computed(() => props.running || props.parallelSending);
const canUseParallelModels = computed(
  () => props.allowModelPicker && !!props.sendParallel && props.models.length > 0,
);

// Grow the box with the draft instead of scrolling inside it; two rows is the
// floor and roughly a half pane the ceiling.
const MAX_INPUT_HEIGHT_PX = 200;

function fitTextarea(): void {
  const el = textareaEl.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_HEIGHT_PX)}px`;
}

watch(text, () => {
  void nextTick(fitTextarea);
});

/** Summary defaults live in the settings blob; the composer starts from them. */
function initParallelDefaults(): void {
  const defaults = settings.labs.parallel;
  summaryModel.value = defaults.summaryModel ? { ...defaults.summaryModel } : null;
  summaryLength.value = defaults.summaryLength;
}

/**
 * Remember the round's summary setup for the next one. Tuning it inside the
 * composer is a preference, not a one-off — without this the same model and
 * length would have to be picked again for every round.
 */
function rememberParallelDefaults(): void {
  settings.labs.parallel.summaryModel = summaryModel.value ? { ...summaryModel.value } : null;
  settings.labs.parallel.summaryLength = summaryLength.value;
}

onMounted(() => {
  initParallelDefaults();
  fitTextarea();
});
watch(
  () => props.backend,
  () => {
    parallelMode.value = false;
    parallelModels.value = [];
    modelDialogOpen.value = false;
    summaryOptionsOpen.value = false;
    editingTarget.value = null;
    // The summary model belongs to the outgoing backend's catalog.
    initParallelDefaults();
  },
);
watch(canUseParallelModels, (available) => {
  if (!available) parallelMode.value = false;
});
watch(busy, (value) => {
  if (!value) return;
  modelDialogOpen.value = false;
  summaryOptionsOpen.value = false;
  editingTarget.value = null;
});

function modelKey(model: ModelChoice | ModelOption | null): string {
  return model ? `${model.providerId}:${model.modelId}` : "default";
}

function modelLabel(model: ModelChoice | null): string {
  if (!model) return t("input.parallelDefaultModel");
  const option = props.models.find((item) => modelKey(item) === modelKey(model));
  return option?.modelName || option?.modelId || model.modelId;
}

function toggleParallelMode(): void {
  if (busy.value || !canUseParallelModels.value) return;
  parallelMode.value = !parallelMode.value;
  modelDialogOpen.value = false;
  if (parallelMode.value && parallelModels.value.length === 0) {
    // The settings' default models first; the composer's own model when
    // nothing survives (no defaults, or the catalog dropped them all).
    const seeds = defaultParallelTargets(props.models);
    parallelModels.value = seeds.length > 0 ? seeds : [props.model ? { ...props.model } : null];
  }
}

function removeParallelModel(index: number): void {
  if (busy.value) return;
  parallelModels.value.splice(index, 1);
  editingTarget.value = null;
}

function setParallelVariant(index: number | null, variant: string | null): void {
  if (busy.value || index === null) return;
  const model = parallelModels.value[index];
  if (!model) return;
  const next = { ...model };
  if (variant) next.variant = variant;
  else delete next.variant;
  parallelModels.value[index] = next;
}

function setSummaryModel(model: ModelChoice | null): void {
  if (busy.value) return;
  summaryModel.value = model ? { ...model } : null;
  rememberParallelDefaults();
}

/** Length is a round-level preference too; keep it for the next send. */
function setSummaryLength(length: ParallelSummaryLength): void {
  if (busy.value) return;
  summaryLength.value = length;
  rememberParallelDefaults();
}

/** The sent lineup becomes the default for the next round. */
function rememberParallelTargets(): void {
  const chosen: ModelChoice[] = [];
  for (const choice of parallelModels.value) {
    if (!choice) continue;
    chosen.push({
      providerId: choice.providerId,
      modelId: choice.modelId,
      variant: choice.variant ?? null,
    });
  }
  settings.labs.parallel.targets = chosen;
}

const summaryLengthLabel = computed(() => {
  if (summaryLength.value === "standard") return t("input.parallelStandard");
  if (summaryLength.value === "none") return t("input.parallelNone");
  return t("input.parallelBrief");
});

const inputPlaceholder = computed(() => {
  if (props.running) {
    return props.queuedCount > 0
      ? t("input.placeholderQueued", { n: props.queuedCount })
      : t("input.placeholderRunningQueue");
  }
  if (parallelMode.value) {
    return t("input.parallelPlaceholder", { n: parallelModels.value.length });
  }
  return t("input.placeholder");
});

/**
 * The head-row context meter. Sits on the left of the otherwise-empty head
 * row so it never competes with the footer's model picker; renders nothing
 * when the backend reports no usage for the session.
 */
const contextMeter = computed(() => {
  const context = props.context;
  if (!context) return null;
  const ratio = context.ratio;
  const pct = ratio === null ? null : Math.round(ratio * 100);
  const level = ratio === null ? "" : ratio >= 0.9 ? "hot" : ratio >= 0.7 ? "warm" : "";
  const count =
    context.window === null
      ? formatTokenCount(context.used)
      : `${formatTokenCount(context.used)} / ${formatTokenCount(context.window)}`;
  const title =
    context.window === null
      ? t("input.contextTitleNoWindow", { used: formatTokenCount(context.used) })
      : t("input.contextTitle", {
          used: formatTokenCount(context.used),
          window: formatTokenCount(context.window),
          pct: pct ?? 0,
        }) + (ratio !== null && ratio >= 0.9 ? `\n${t("input.contextHint")}` : "");
  return {
    level,
    pct: pct === null ? "" : `${Math.max(pct, context.used > 0 ? 1 : 0)}%`,
    width: ratio === null ? "0%" : `${Math.min(Math.round(ratio * 100), 100)}%`,
    count,
    title,
  };
});

/** The selected model's capability, when the catalog already knows it. */
const canAttach = computed(() => {
  const choices = parallelMode.value ? parallelModels.value : [props.model];
  return choices.every((choice) => {
    if (!choice) return true;
    const option = props.models.find(
      (item) => item.providerId === choice.providerId && item.modelId === choice.modelId,
    );
    return option ? option.attachment : true;
  });
});

function flashNotice(message: string): void {
  notice.value = message;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice.value = "";
  }, 2500);
}

function addFiles(files: FileList | File[]): void {
  if (!props.allowAttachments) {
    flashNotice(t("input.noAttachments"));
    return;
  }
  const notes: string[] = [];
  let list = [...files];
  // The attachment capability flags media input (images); plain-text
  // attachments ride along with any model.
  if (!canAttach.value) {
    if (list.some((f) => f.type.startsWith("image/"))) {
      list = list.filter((f) => !f.type.startsWith("image/"));
      notes.push(t("input.noImageSupport"));
    }
  }
  if (list.length === 0) {
    if (notes.length > 0) flashNotice(notes.join("；"));
    return;
  }
  // Pin the staging to the target it started in: a Word conversion that
  // settles after the user switched sessions (or the composer unmounted)
  // must not drop its chips into the new context — they would cross
  // sessions and projects. Rejected staging simply vanishes; the file can
  // be re-attached where it belongs.
  const targetAtStart = attachmentTargetKey(props.backend, props.sessionId);
  changePendingAttachmentReads(targetAtStart, 1);
  void readAttachmentsBound(
    list,
    () => attachmentTargetKey(props.backend, props.sessionId) !== targetAtStart,
  )
    .then(({ staged, notes: stageNotes }) => {
      if (staged.length > 0) attachments.value = [...attachments.value, ...staged];
      flashNotice([...notes, ...stageNotes].join("；"));
    })
    .catch(() => {})
    .finally(() => changePendingAttachmentReads(targetAtStart, -1));
}

function onFilePicked(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (input.files && input.files.length > 0) addFiles(input.files);
  input.value = ""; // so picking the same file again still fires change
}

function removeAttachment(id: string): void {
  attachments.value = attachments.value.filter((a) => a.id !== id);
}

function onPaste(event: ClipboardEvent): void {
  const data = event.clipboardData;
  const files = data?.files;
  if (files && files.length > 0) {
    // Swallow the paste either way: a pasted file would otherwise land as
    // nothing (or garbage) in the textarea once we refuse it.
    event.preventDefault();
    void acceptArrivingFiles(files, data?.items);
    return;
  }
  const el = textareaEl.value;
  const pasted = data?.getData("text/plain") ?? "";
  if (!el || !looksLikeCode(pasted)) return;
  // An odd number of ``` markers above the caret means the user is already
  // typing inside their own fence — placing the code there verbatim.
  const fences = (text.value.slice(0, el.selectionStart).match(/```/g) ?? []).length;
  if (fences % 2 === 1) return;
  event.preventDefault();
  insertAtCaret(el, wrapCodeFence(pasted));
  flashNotice(t("input.codeFenceNotice"));
}

/** Splice an edit in through insertText so it stays on the undo stack. */
function applyTextEdit(el: HTMLTextAreaElement, edit: TextEdit): void {
  el.focus();
  el.setSelectionRange(edit.from, edit.to);
  if (document.execCommand("insertText", false, edit.insert)) {
    el.setSelectionRange(edit.start, edit.end);
    return;
  }
  text.value = text.value.slice(0, edit.from) + edit.insert + text.value.slice(edit.to);
  void nextTick(() => el.setSelectionRange(edit.start, edit.end));
}

/** execCommand-less fallback path for insertText; caret lands after the text. */
function insertAtCaret(el: HTMLTextAreaElement, insert: string): void {
  el.focus();
  if (document.execCommand("insertText", false, insert)) return;
  const from = el.selectionStart;
  const to = el.selectionEnd;
  text.value = text.value.slice(0, from) + insert + text.value.slice(to);
}

function onTabKey(event: KeyboardEvent): void {
  const el = textareaEl.value;
  if (!el || event.isComposing) return;
  const edit = event.shiftKey
    ? outdentLines(text.value, el.selectionStart, el.selectionEnd)
    : indentLines(text.value, el.selectionStart, el.selectionEnd);
  applyTextEdit(el, edit);
}

function togglePreview(): void {
  previewing.value = !previewing.value;
  if (!previewing.value) {
    void nextTick(() => {
      fitTextarea();
      textareaEl.value?.focus();
    });
  }
}

function onDragOver(): void {
  // A drop always lands something: files stage as attachments where the
  // backend takes them, and folders become path text everywhere — so the
  // highlight must not depend on the attachment capability.
  dragOver.value = true;
}

async function onDrop(event: DragEvent): Promise<void> {
  dragOver.value = false;
  const dt = event.dataTransfer;
  if (!dt || dt.files.length === 0) return;
  await acceptArrivingFiles(dt.files, dt.items);
}

/**
 * A drop or paste batch: directories land as absolute path text, files stage
 * as attachments. The path route is plain text, so it runs even where the
 * backend takes no attachments at all.
 */
async function acceptArrivingFiles(
  files: FileList | File[],
  items: DataTransferItemList | undefined,
): Promise<void> {
  const list = [...files];
  const flags = await readDirectoryFlags(list, items);
  const arriving: ArrivingItem[] = list.map((file, index) => ({
    file,
    isDirectory: flags[index] ?? null,
  }));
  const { pathText, files: rest } = splitArrivingItems(arriving, resolveFilePath);
  if (pathText !== "") insertPathsAtCaret(pathText);
  if (rest.length > 0) addFiles(rest);
}

function resolveFilePath(file: File): string | null {
  return window.awefork.pathForFile(file);
}

/**
 * Per-item directory flags for an arriving batch, index-aligned with
 * `files`. webkitGetAsEntry is the only thing that can tell a directory
 * from a file before reading it; a transfer that will not say (a synthetic
 * one) yields nulls, and the splitter then keeps everything a file.
 */
function readDirectoryFlags(
  files: readonly File[],
  items: DataTransferItemList | undefined,
): Promise<(boolean | null)[]> {
  const fileItems = items ? Array.from(items).filter((item) => item.kind === "file") : [];
  if (fileItems.length !== files.length) return Promise.resolve(files.map(() => null));
  return Promise.all(
    fileItems.map(
      (item) =>
        new Promise<boolean | null>((resolve) => {
          const withEntry = item as DataTransferItem & {
            webkitGetAsEntry?: () => { isDirectory: boolean } | null;
          };
          try {
            const entry = withEntry.webkitGetAsEntry?.();
            resolve(entry ? entry.isDirectory : null);
          } catch {
            resolve(null);
          }
        }),
    ),
  );
}

/**
 * Absolute paths land verbatim, each on its own line, spliced in through
 * insertText so the native undo stack covers the edit.
 */
function insertPathsAtCaret(pathText: string): void {
  const el = textareaEl.value;
  if (!el) {
    // Preview mode: the textarea is swapped out, so append to the draft.
    text.value = text.value === "" ? `${pathText}\n` : `${text.value}\n${pathText}\n`;
    return;
  }
  const before = text.value.slice(0, el.selectionStart);
  const prefix = before === "" || before.endsWith("\n") ? "" : "\n";
  insertAtCaret(el, `${prefix}${pathText}\n`);
}

onUnmounted(() => {
  if (noticeTimer) clearTimeout(noticeTimer);
});

/** Keep the effort level across a model switch when the new model has it too. */
function onModelPicked(choice: ModelChoice | null): void {
  const previous = props.model?.variant ?? null;
  if (choice && previous) {
    const supported =
      props.models.find((m) => m.providerId === choice.providerId && m.modelId === choice.modelId)
        ?.variants ?? [];
    if (supported.includes(previous)) {
      emit("set-model", { ...choice, variant: previous });
      return;
    }
  }
  emit("set-model", choice);
}

function onVariantPicked(variant: string | null): void {
  if (!props.model) return;
  emit("set-model", { ...props.model, variant });
}

/**
 * Enter during IME composition confirms the candidate word instead of sending;
 * keyCode 229 backstops
 * Safari, which leaves isComposing unset on the committing keydown.
 */
function onEnterKey(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  submit();
}

async function submit(): Promise<void> {
  if (attachmentsReading.value) return;
  const value = text.value.trim();
  const sentText = text.value;
  const sentAttachments = attachments.value;
  const sentPreviewing = previewing.value;
  const sentTarget = activeComposerKey;
  // A run in flight no longer blocks the composer: the prompt queues behind it
  // (state.sendPromptToBackend decides), so `busy` only gates parallel sends,
  // which need the whole session to themselves.
  if (!value || (busy.value && !props.running)) return;
  if (props.running && parallelMode.value) {
    flashNotice(t("input.queueNoParallel"));
    return;
  }
  if (
    parallelMode.value &&
    !canAttach.value &&
    attachments.value.some((attachment) => attachment.mime.startsWith("image/"))
  ) {
    flashNotice(t("input.parallelNoImageSupport"));
    return;
  }
  // Attachment capability is checked against the FINAL payload at send time:
  // a chip staged under a vision model then switched to a text-only model
  // would otherwise go out with an image the backend cannot read.
  if (
    !parallelMode.value &&
    !canAttach.value &&
    attachments.value.some((attachment) => attachment.mime.startsWith("image/"))
  ) {
    flashNotice(t("input.parallelNoImageSupport"));
    return;
  }
  const promptAttachments = toPromptAttachments(attachments.value);
  if (parallelMode.value) {
    if (parallelModels.value.length < 2) {
      flashNotice(t("input.parallelNeedTwo"));
      return;
    }
    if (!props.sendParallel) return;
    try {
      const accepted = await props.sendParallel(
        value,
        promptAttachments,
        [...parallelModels.value],
        {
          model: summaryModel.value ? { ...summaryModel.value } : null,
          length: summaryLength.value,
        },
      );
      if (!accepted) return;
      // The next round starts from this one's lineup, so a repeat question
      // does not have to be reassembled model by model.
      rememberParallelTargets();
    } catch (error) {
      flashNotice(error instanceof Error ? error.message : String(error));
      return;
    }
  } else {
    // false = refused (full queue, backend gone): keep text and attachments —
    // the composer holds the only copy of this draft.
    const accepted = await props.send(value, promptAttachments);
    if (accepted === false) return;
  }
  if (
    activeComposerKey === sentTarget &&
    text.value === sentText &&
    attachments.value === sentAttachments &&
    previewing.value === sentPreviewing
  ) {
    text.value = "";
    attachments.value = [];
    previewing.value = false;
    // The composer may have unmounted while the send was in flight (the pane
    // switched to a comparison): its watcher is gone, so the parked copy must
    // be spent here too, or the sent text comes back as a draft.
    savePaneDraft(sentTarget);
  }
}

/**
 * Replace the running turn with this prompt. Same guards as a send, then the
 * host aborts the run and starts this one immediately — the queue is bypassed
 * on purpose, because the user is saying "this instead", not "this after".
 */
function interrupt(): void {
  if (attachmentsReading.value) return;
  const value = text.value.trim();
  if (!value) return;
  if (parallelMode.value) {
    flashNotice(t("input.queueNoParallel"));
    return;
  }
  const sentText = text.value;
  const sentAttachments = attachments.value;
  const sentPreviewing = previewing.value;
  const sentTarget = activeComposerKey;
  void (async () => {
    // false = the interrupt was refused (abort failed, send refused): keep
    // the draft — the composer holds the only copy.
    const accepted = await props.interrupt(value, toPromptAttachments(attachments.value));
    if (accepted === false) return;
    if (
      activeComposerKey === sentTarget &&
      text.value === sentText &&
      attachments.value === sentAttachments &&
      previewing.value === sentPreviewing
    ) {
      text.value = "";
      attachments.value = [];
      previewing.value = false;
      savePaneDraft(sentTarget);
    }
  })();
}

/** Pane host pulls this after a new conversation so the first prompt starts typing at once. */
function focus(): void {
  textareaEl.value?.focus();
}

defineExpose({ focus });
</script>

<style scoped>
.parallel-composer {
  margin: 0;
  min-width: 0;
  padding: 8px;
}

.parallel-composer .parallel-target-list {
  gap: 5px;
}

.parallel-composer .parallel-model-chip {
  max-width: 100%;
  gap: 0;
  padding: 0 4px 0 0;
}

.parallel-composer .parallel-model-chip .parallel-target-settings {
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 0 1 auto;
  width: auto;
  height: auto;
  border-radius: 999px;
  gap: 5px;
  padding: 4px 5px;
  color: inherit;
}

.parallel-composer .parallel-model-chip .parallel-target-settings:hover {
  background: var(--primary-soft);
  color: var(--primary-deep);
}

.parallel-target-variant {
  flex: 0 0 auto;
  font-size: 10px;
  color: var(--ink-faint);
}

.parallel-target-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 2px 0;
  font-size: 11px;
  color: var(--ink-faint);
}

.parallel-target-options > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.parallel-summary-entry {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-top: 7px;
  border-top: 1px solid var(--line);
  padding: 7px 1px 0;
  text-align: left;
  color: var(--ink-faint);
  font-size: 10.5px;
}

.parallel-summary-entry > span:last-child {
  flex: 0 0 auto;
  color: var(--primary-deep);
}

.parallel-summary-current {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.parallel-composer .parallel-summary-options {
  flex-wrap: wrap;
  align-items: center;
}

.parallel-composer .parallel-summary-options :deep(.mp) {
  flex-basis: 100%;
  min-width: 0;
  margin-bottom: 4px;
}

.parallel-composer .parallel-summary-options :deep(.mp-btn) {
  max-width: 100%;
}

.parallel-composer:disabled {
  opacity: 0.65;
}
</style>
