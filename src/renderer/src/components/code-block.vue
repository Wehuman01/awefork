<template>
  <div class="md-codeblock">
    <div class="md-cb-bar">
      <span class="md-cb-lang">{{ lang || "text" }}</span>
      <button type="button" class="md-cb-copy" :class="{ ok: copied }" @click="copy">
        {{ copied ? t("code.copied") : t("code.copy") }}
      </button>
    </div>
    <pre><code><template v-for="(seg, i) in renderedSegs" :key="i"><mark v-if="seg.hit" :class="seg.current ? 'pf-hit pf-current' : 'pf-hit'">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template></code></pre>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import type { TextSeg } from "../find";
import { t } from "../i18n";

const props = defineProps<{
  lang: string;
  code: string;
  /** Pre-split find segments from markdown-view; undefined = whole code. */
  segs?: TextSeg[];
  /** Which of THIS block's marks is the current hit (markdown-view's walk
   *  computes it block-relative); -1/undefined = none. */
  currentMarkIndex?: number;
}>();

const renderedSegs = computed(() => {
  let ordinal = 0;
  const segs = props.segs ?? [{ text: props.code, hit: false }];
  return segs.map((seg) => {
    const current = seg.hit && ordinal === (props.currentMarkIndex ?? -1);
    if (seg.hit) ordinal += 1;
    return { ...seg, current };
  });
});

const copied = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.code);
    copied.value = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      copied.value = false;
    }, 1500);
  } catch {
    // Clipboard denied — the text is still selectable; nothing to recover to.
  }
}

// A streaming reply swaps code blocks wholesale; drop the pending reset so
// the timer can't flip `copied` on a block that no longer exists.
onUnmounted(() => {
  if (timer) clearTimeout(timer);
});
</script>
