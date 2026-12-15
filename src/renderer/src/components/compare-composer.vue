<template>
  <form
    class="cmp-composer"
    :class="{ dragging: dragOver && allowAttachments }"
    @submit.prevent="submit"
    @dragover.prevent="onDragOver"
    @dragleave="dragOver = false"
    @drop.prevent="onDrop"
  >
    <div class="cmp-composer-head">
      <span>{{ t("compare.title") }}</span>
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
        :title="t('compare.addAttachment')"
        @click="fileInputEl?.click()"
      >📎</button>
      <button
        type="button"
        class="preview"
        :class="{ on: previewing }"
        :title="previewing ? t('compare.backToEdit') : t('compare.previewTitle')"
        @click="previewing = !previewing"
      >{{ previewing ? t("compare.edit") : t("compare.preview") }}</button>
    </div>

    <div class="cmp-targets">
      <div v-for="target in targets" :key="target.id" class="cmp-target" :class="target.side">
        <label class="cmp-target-toggle">
          <input v-model="selected[target.id]" type="checkbox" />
          <span :title="target.title">{{ target.title }}</span>
        </label>
        <span v-if="target.running" class="cmp-target-running">{{ t("compare.running") }}</span>
        <button
          v-if="target.running"
          type="button"
          class="cmp-target-stop"
          :disabled="stopping[target.id]"
          @click="stop(target.id)"
          >{{ t("compare.stop") }}</button>
        <div v-else class="cmp-target-models">
          <ModelPicker
            :model-value="target.model"
            :models="models"
            :favorite-models="favoriteModels"
            :recent-models="recentModels"
            :title="t('compare.pickModel', { title: target.title })"
            @update:model-value="setModel(target.id, $event)"
            @toggle-favorite="$emit('toggle-favorite', $event)"
          />
          <VariantPicker
            :model="target.model"
            :models="models"
            :title="t('compare.pickVariant', { title: target.title })"
            @select="setVariant(target.id, $event)"
          />
        </div>
        <span v-if="errors[target.id]" class="cmp-target-error" :title="errors[target.id]">⚠ {{ errors[target.id] }}</span>
      </div>
    </div>

    <div v-if="attachments.length > 0 || notice || unsupportedImageTargets.length > 0" class="chat-input-atts">
      <span v-for="attachment in attachments" :key="attachment.id" class="att-chip">
        <button
          v-if="attachment.mime.startsWith('image/')"
          type="button"
          class="att-open"
          :title="t('attachments.preview')"
          @click="openLocalAttachmentPreview(attachment.name, attachment.dataUrl)"
        >
          <img :src="attachment.dataUrl" class="att-thumb" alt="" />
          <span class="att-name">{{ attachment.name }}</span>
        </button>
        <template v-else>
          <span class="att-ico">📎</span>
          <span class="att-name" :title="attachment.name">{{ attachment.name }}</span>
        </template>
        <button type="button" class="att-x" :title="t('compare.remove')" @click="removeAttachment(attachment.id)">✕</button>
      </span>
      <span v-if="notice" class="att-notice">{{ notice }}</span>
      <span v-if="unsupportedImageTargets.length > 0" class="att-notice">{{ t("compare.noImageSupport", { list: unsupportedImageTargets.join(listSep) }) }}</span>
    </div>

    <textarea
      v-if="!previewing"
      ref="textareaEl"
      v-model="text"
      :placeholder="t('compare.placeholder')"
      rows="2"
      @keydown.meta.enter="onSubmitKey"
      @keydown.ctrl.enter="onSubmitKey"
      @keydown.tab.prevent="onTabKey"
      @paste="onPaste"
    ></textarea>
    <div v-else class="chat-input-preview">
      <MarkdownView v-if="text.trim()" :source="text" user />
      <p v-else class="chat-input-preview-empty">{{ t("compare.previewEmpty") }}</p>
    </div>

    <div class="cmp-composer-foot">
      <span class="cmp-composer-hint">{{ t("compare.hint") }}</span>
        <button type="submit" class="send" :disabled="!canSend">{{ sendLabel }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ATTACHMENT_ACCEPT } from "../../../shared/attachment-kinds";
import type { ModelChoice, ModelOption, PromptAttachment } from "../../../shared/types";
import { openLocalAttachmentPreview } from "../attachment-preview";
import { type DraftAttachment, readAttachmentsBound, toPromptAttachments } from "../attachments";
import { listSep, t } from "../i18n";
import {
  indentLines,
  looksLikeCode,
  outdentLines,
  type TextEdit,
  wrapCodeFence,
} from "../input-editing";
import type { PromptSendResult } from "../state";
import { MarkdownView } from "./markdown-view";
import ModelPicker from "./model-picker.vue";
import VariantPicker from "./variant-picker.vue";

interface CompareTarget {
  id: string;
  side: "left" | "right";
  title: string;
  model: ModelChoice | null;
  running: boolean;
}

const props = withDefaults(
  defineProps<{
    targets: readonly CompareTarget[];
    models: readonly ModelOption[];
    allowAttachments: boolean;
    /** Starred models for the picker's Favorites group. */
    favoriteModels?: readonly ModelChoice[];
    /** Recent hand-picked models for the picker's Recent group. */
    recentModels?: readonly ModelChoice[];
    send: (
      ids: readonly string[],
      text: string,
      models: Readonly<Record<string, ModelChoice | null>>,
      attachments: PromptAttachment[],
    ) => Promise<PromptSendResult[]>;
    abort: (sessionId: string) => Promise<string | null>;
  }>(),
  { favoriteModels: () => [], recentModels: () => [] },
);
const emit = defineEmits<{
  "set-model": [sessionId: string, model: ModelChoice | null];
  "toggle-favorite": [model: ModelChoice];
}>();

const text = ref("");
const attachments = ref<DraftAttachment[]>([]);
const selected = ref<Record<string, boolean>>({});
const errors = ref<Record<string, string>>({});
const stopping = ref<Record<string, boolean>>({});
const previewing = ref(false);
const dragOver = ref(false);
const notice = ref("");
const textareaEl = ref<HTMLTextAreaElement | null>(null);
const fileInputEl = ref<HTMLInputElement | null>(null);
const sending = ref(false);
const pendingAttachmentReads = ref<Record<string, number>>({});

function attachmentTargetKey(): string {
  return JSON.stringify(props.targets.map((target) => target.id));
}
function activeSendKey(): string {
  return JSON.stringify(selectedTargets.value.map((target) => target.id));
}
const attachmentsReading = computed(
  () => (pendingAttachmentReads.value[attachmentTargetKey()] ?? 0) > 0,
);
function changePendingAttachmentReads(key: string, delta: number): void {
  const count = (pendingAttachmentReads.value[key] ?? 0) + delta;
  const next = { ...pendingAttachmentReads.value };
  if (count > 0) next[key] = count;
  else delete next[key];
  pendingAttachmentReads.value = next;
}

// Key on the joined ids, not the array: targets recomputes on every running/
// model flip, and an array source would wipe error chips mid-run — a failed
// side's notice must survive until the other side's run settles.
watch(
  () => props.targets.map((target) => target.id).join("\n"),
  () => {
    selected.value = Object.fromEntries(
      props.targets.map((target) => [target.id, selected.value[target.id] ?? true]),
    );
    errors.value = {};
  },
  { immediate: true },
);

const selectedTargets = computed(() =>
  props.targets.filter((target) => selected.value[target.id] !== false),
);
const readyTargets = computed(() => selectedTargets.value.filter((target) => !target.running));
const hasImageAttachment = computed(() =>
  attachments.value.some((attachment) => attachment.mime.startsWith("image/")),
);
const unsupportedImageTargets = computed(() =>
  hasImageAttachment.value
    ? readyTargets.value
        .filter((target) => {
          if (!target.model) return false;
          return (
            props.models.find(
              (model) =>
                model.providerId === target.model?.providerId &&
                model.modelId === target.model?.modelId,
            )?.attachment === false
          );
        })
        .map((target) => target.title)
    : [],
);
const canSend = computed(
  () =>
    text.value.trim().length > 0 &&
    readyTargets.value.length > 0 &&
    unsupportedImageTargets.value.length === 0 &&
    !sending.value &&
    !attachmentsReading.value,
);
const sendLabel = computed(() => {
  const count = readyTargets.value.length;
  if (count === 2) return t("compare.sendBoth");
  if (count === 1)
    return t("compare.sendSide", {
      side: readyTargets.value[0]?.side === "left" ? t("compare.sideLeft") : t("compare.sideRight"),
    });
  return t("compare.noTargets");
});

function setModel(sessionId: string, model: ModelChoice | null): void {
  const previous = props.targets.find((target) => target.id === sessionId)?.model?.variant ?? null;
  if (model && previous) {
    const supported =
      props.models.find(
        (item) => item.providerId === model.providerId && item.modelId === model.modelId,
      )?.variants ?? [];
    emit(
      "set-model",
      sessionId,
      supported.includes(previous) ? { ...model, variant: previous } : model,
    );
    return;
  }
  emit("set-model", sessionId, model);
}

function setVariant(sessionId: string, variant: string | null): void {
  const model = props.targets.find((target) => target.id === sessionId)?.model;
  if (model) emit("set-model", sessionId, { ...model, variant });
}

function flashNotice(message: string): void {
  notice.value = message;
  window.setTimeout(() => {
    if (notice.value === message) notice.value = "";
  }, 2500);
}

function addFiles(files: FileList | File[]): void {
  if (!props.allowAttachments) {
    flashNotice(t("compare.attachUnsupported"));
    return;
  }
  const targetAtStart = attachmentTargetKey();
  changePendingAttachmentReads(targetAtStart, 1);
  void readAttachmentsBound([...files], () => attachmentTargetKey() !== targetAtStart)
    .then(({ staged, notes }) => {
      if (staged.length > 0) attachments.value = [...attachments.value, ...staged];
      if (notes.length > 0) flashNotice(notes.join("；"));
    })
    .catch(() => {})
    .finally(() => changePendingAttachmentReads(targetAtStart, -1));
}

function onFilePicked(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (input.files && input.files.length > 0) addFiles(input.files);
  input.value = "";
}

function removeAttachment(id: string): void {
  attachments.value = attachments.value.filter((item) => item.id !== id);
}

function onDragOver(): void {
  if (props.allowAttachments) dragOver.value = true;
}

function onDrop(event: DragEvent): void {
  dragOver.value = false;
  const files = event.dataTransfer?.files;
  if (files && files.length > 0) addFiles(files);
}

function applyTextEdit(el: HTMLTextAreaElement, edit: TextEdit): void {
  el.focus();
  el.setSelectionRange(edit.from, edit.to);
  if (document.execCommand("insertText", false, edit.insert)) {
    el.setSelectionRange(edit.start, edit.end);
    return;
  }
  text.value = text.value.slice(0, edit.from) + edit.insert + text.value.slice(edit.to);
}

function onTabKey(event: KeyboardEvent): void {
  const el = textareaEl.value;
  if (!el || event.isComposing) return;
  applyTextEdit(
    el,
    event.shiftKey
      ? outdentLines(text.value, el.selectionStart, el.selectionEnd)
      : indentLines(text.value, el.selectionStart, el.selectionEnd),
  );
}

function onPaste(event: ClipboardEvent): void {
  const files = event.clipboardData?.files;
  if (files && files.length > 0) {
    event.preventDefault();
    addFiles(files);
    return;
  }
  const el = textareaEl.value;
  const pasted = event.clipboardData?.getData("text/plain") ?? "";
  if (!el || !looksLikeCode(pasted)) return;
  if ((text.value.slice(0, el.selectionStart).match(/```/g) ?? []).length % 2 === 1) return;
  event.preventDefault();
  applyTextEdit(el, {
    from: el.selectionStart,
    to: el.selectionEnd,
    insert: wrapCodeFence(pasted),
    start: el.selectionStart + wrapCodeFence(pasted).length,
    end: el.selectionStart + wrapCodeFence(pasted).length,
  });
}

async function submit(): Promise<void> {
  if (!canSend.value || sending.value) return;
  const targets = readyTargets.value;
  const models = Object.fromEntries(targets.map((target) => [target.id, target.model]));
  const targetKey = activeSendKey();
  const sentText = text.value;
  const sentAttachments = attachments.value;
  const sentPreviewing = previewing.value;
  sending.value = true;
  errors.value = {};
  try {
    const results = await props.send(
      targets.map((target) => target.id),
      sentText.trim(),
      models,
      toPromptAttachments(sentAttachments),
    );
    if (activeSendKey() !== targetKey) return;
    const failed = Object.fromEntries(
      results.flatMap((result) => (result.error ? [[result.sessionId, result.error]] : [])),
    );
    errors.value = failed;
    const allAccepted = results.length === targets.length && Object.keys(failed).length === 0;
    if (
      allAccepted &&
      text.value === sentText &&
      attachments.value === sentAttachments &&
      previewing.value === sentPreviewing
    ) {
      text.value = "";
      attachments.value = [];
      previewing.value = false;
    }
  } finally {
    sending.value = false;
  }
}

function onSubmitKey(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  void submit();
}

async function stop(sessionId: string): Promise<void> {
  stopping.value = { ...stopping.value, [sessionId]: true };
  const error = await props.abort(sessionId);
  if (error) errors.value = { ...errors.value, [sessionId]: error };
  stopping.value = { ...stopping.value, [sessionId]: false };
}
</script>
