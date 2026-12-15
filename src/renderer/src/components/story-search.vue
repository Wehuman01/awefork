<template>
  <button
    v-if="!open"
    type="button"
    class="panel-pill"
    :title="t('story.openTitle')"
    @click="openSearch"
  >{{ t("story.openButton") }}<span v-if="!open && searchQuery.trim()" class="ss-pill-count">{{ storySearchHits.length }}</span></button>
  <div v-else class="story-search">
    <div class="ss-box">
      <span class="ss-icon">🔍</span>
      <input
        ref="inputEl"
        v-model="searchQuery"
        type="text"
        :placeholder="t('story.placeholder')"
        @keydown.esc="close"
      />
      <span v-if="searchQuery.trim()" class="ss-count">{{ t("story.hits", { n: storySearchHits.length }) }}</span>
      <button type="button" class="ss-close" :title="t('story.closeTitle')" @click="close">✕</button>
    </div>
    <div v-if="searchQuery.trim() && storySearchHits.length > 0" class="ss-results">
      <button
        v-for="hit in storySearchHits"
        :key="hit.nodeId"
        type="button"
        class="ss-hit"
        @click="jump(hit)"
      >
        <span class="ss-hit-head">
          <span v-if="pinnedOf(hit)" class="ss-pin" :title="t('story.pinned')">📌</span>
          <span class="ss-field" :class="hit.field">{{ fieldLabel(hit.field) }}</span>
          <span class="ss-hit-title">{{ titleOf(hit) }}</span>
          <span v-if="hitTags(hit).length > 0" class="ss-tags">
            <span
              v-for="tag in hitTags(hit).slice(0, 2)"
              :key="tag"
              class="ss-tag"
              :style="{ color: tagColor(tag), background: tagBg(tag) }"
            >{{ tag }}</span>
            <span v-if="hitTags(hit).length > 2" class="ss-tag ss-tag-more"
              >+{{ hitTags(hit).length - 2 }}</span>
          </span>
        </span>
        <span class="ss-snippet">{{ hit.snippet.slice(0, hit.matchStart) }}<mark>{{ hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength) }}</mark>{{ hit.snippet.slice(hit.matchStart + hit.matchLength) }}</span>
      </button>
    </div>
    <div v-else-if="searchQuery.trim()" class="ss-results">
      <p class="ss-empty">{{ t("story.empty") }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import type { TurnNode } from "../../../shared/canvas-graph";
import type { TurnSearchHit } from "../../../shared/turn-search";
import { t } from "../i18n";
import {
  searchQuery,
  selectTurn,
  store,
  storySearchHits,
  tagBg,
  tagColor,
  tagsOf,
  turnGraph,
} from "../state";

const emit = defineEmits<{ jump: [node: TurnNode] }>();

const open = ref(false);
const inputEl = ref<HTMLInputElement | null>(null);

/** True while this panel owns the shared query visually (box open). The
 *  pane's find bar writes searchQuery too — the canvas rings hits either
 *  way — but the box only renders when opened as a panel. */
const ownsQuery = open;

const nodeById = computed(() => new Map(turnGraph.value.nodes.map((n) => [n.id, n])));

function titleOf(hit: TurnSearchHit): string {
  return nodeById.value.get(hit.nodeId)?.title ?? "";
}

/** The hit's session pinned? Same source as the sidebar row badge. */
function pinnedOf(hit: TurnSearchHit): boolean {
  const node = nodeById.value.get(hit.nodeId);
  return node !== undefined && store.pins.includes(node.sessionId);
}

/** The hit session's tags — same chips the sidebar row shows. */
function hitTags(hit: TurnSearchHit): string[] {
  const node = nodeById.value.get(hit.nodeId);
  return node ? tagsOf(node.sessionId) : [];
}

function fieldLabel(field: TurnSearchHit["field"]): string {
  return field === "prompt"
    ? t("story.fieldPrompt")
    : field === "preview"
      ? t("story.fieldReply")
      : t("story.fieldTool");
}

function openSearch(): void {
  open.value = true;
  void nextTick(() => inputEl.value?.focus());
}

function close(): void {
  open.value = false;
  searchQuery.value = "";
}

function jump(hit: TurnSearchHit): void {
  const node = nodeById.value.get(hit.nodeId);
  if (!node) return;
  void selectTurn(node);
  emit("jump", node);
  // The panel folds but the QUERY LIVES ON: the canvas keeps ringing the
  // matching cards (the pill shows the hit count), and the pane's find bar
  // inherits the same terms — the jump's target turn opens pre-highlighted
  // instead of dropping the reader at the top of a 22k-token reply.
  open.value = false;
}

// ⌘/Ctrl+F opens the story search from anywhere in the app.
function onKeydown(event: KeyboardEvent): void {
  if (event.key.toLowerCase() !== "f" || !(event.metaKey || event.ctrlKey)) return;
  // Typing targets keep their own ⌘F habits (the pane's find bar handles
  // those), and a reader already inside the context pane gets the pane's
  // find bar, not the canvas panel — the pane's handler answers this first.
  // The target can be window/document (no .closest) when nothing holds
  // focus; instanceof guards the probe without claiming anything about it.
  const target = event.target;
  const isTyping =
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
  const inPane = target instanceof HTMLElement && target.closest(".context") !== null;
  if (isTyping || inPane) return;
  event.preventDefault();
  openSearch();
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>
