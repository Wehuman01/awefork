/**
 * Renders markdown.ts's block tree as vnodes. Text only ever becomes text
 * nodes here, so reply content cannot smuggle in HTML — the sole exception
 * is math: math.ts renders TeX through KaTeX (trust disabled, errors shown
 * as red source) and that output is injected as innerHTML. Links route
 * through the openExternal IPC (shell.openExternal) instead of navigating
 * the app window. Single newlines inside a paragraph render as <br> — the
 * chat-pane reading of a hard-wrapped model reply.
 */

import {
  defineComponent,
  h,
  type InjectionKey,
  inject,
  provide,
  ref,
  type VNode,
  type VNodeChild,
} from "vue";
import { isLocalPath } from "../../../shared/local-path";
import { splitOnTerm, type TextSeg } from "../find";
import { t } from "../i18n";
import {
  downgradeUserBlocks,
  type MdBlock,
  type MdInline,
  type MdListBlock,
  type MdListItem,
  parseMarkdown,
} from "../markdown";
import { renderTex } from "../math";
import { reportActionError } from "../state";
import CodeBlock from "./code-block.vue";

function openLink(event: MouseEvent, href: string): void {
  event.preventDefault();
  if (isLocalPath(href)) {
    void window.awefork
      .openPath(href)
      .then((result) => {
        if (!result.ok) reportActionError(result.error ?? t("msg.openPathFailed"));
      })
      .catch(() => reportActionError(t("msg.openPathFailed")));
    return;
  }
  void window.awefork.openExternal(href).catch(() => {
    // Nothing sane to tell the user about a dead link click.
  });
}

/** The pane's active find terms. Set by branch-context's find bar; null =
 *  no find active, every chunk renders whole. REACTIVE: the render walks
 *  read `.value` inside MarkdownView's render function, so a matcher change
 *  invalidates every message row — a plain module variable would set nothing
 *  off and the marks would never appear (the pane's props did not change). */
const findMatcher = ref<RegExp | null>(null);
/** Set by MarkdownView's render: the row-relative mark index to flag as the
 *  CURRENT hit. Per-instance by construction — one instance renders one
 *  message row, and its walk resets the counter at the top. */
let findCurrentOrdinal = -1;
/** Marks rendered so far in this walk; reset per MarkdownView render. */
let markOrdinal = 0;

/**
 * Only a message list's markdown marks with the find terms: its counter walks
 * the pane's message rows, and every other MarkdownView sharing the pane — the
 * composer's preview above all, a comparison cell, the file preview — would
 * light up hits the counter never promised.
 */
const FIND_SCOPE: InjectionKey<true> = Symbol("paneFindScope");
export function providePaneFindScope(): void {
  provide(FIND_SCOPE, true);
}

/**
 * The matcher THIS render marks with — the pane's find terms inside a message
 * list, null anywhere else. Per-render state like the ordinals above: every
 * MarkdownView walk sets it first and reads nothing else.
 */
let renderMatcher: RegExp | null = null;

/** The find bar calls this on every query/state change before the next paint. */
export function setPaneFind(matcher: RegExp | null): void {
  // Same value → no reactive notify; a fresh RegExp instance per query
  // change always differs, so the marks repaint exactly when terms change.
  if (findMatcher.value !== matcher) findMatcher.value = matcher;
}

/** The mark vnode for a hit segment: tracks the walk's ordinal counter and
 *  flags the CURRENT hit. */
function hitNode(text: string): VNode {
  const ordinal = markOrdinal++;
  const current = ordinal === findCurrentOrdinal;
  return h("mark", { class: current ? "pf-hit pf-current" : "pf-hit" }, text);
}

/** One text/code chunk → plain text and mark spans, in order. */
function segNodes(segs: TextSeg[]): VNodeChild[] {
  return segs.map((seg) => (seg.hit ? hitNode(seg.text) : seg.text));
}

/**
 * A chunk's segments woven with its original line breaks. A mark boundary is
 * not a line break: only a newline present in an unmarked source segment may
 * produce <br>. The old implementation inserted one before every hit, which
 * turned a single sentence into three lines when find was active.
 */
function breakNodes(segs: TextSeg[]): VNodeChild[] {
  const out: VNodeChild[] = [];
  for (const seg of segs) {
    if (seg.hit) {
      out.push(hitNode(seg.text));
      continue;
    }
    const runs = seg.text.split("\n");
    for (let i = 0; i < runs.length; i += 1) {
      if (i > 0) out.push(h("br"));
      const run = runs[i];
      if (run) out.push(run);
    }
  }
  return out;
}

/**
 * Marks emitted so far in THIS MarkdownView's walk, counting text, inline
 * code AND code-block hits in one sequence — the same order find.ts's
 * counter uses. Code blocks receive their block-relative current index
 * through codeCurrentIndex at render time.
 */
function countSegHits(text: string): number {
  const re = renderMatcher;
  if (!re || text === "") return 0;
  let count = 0;
  for (const match of text.matchAll(re)) {
    if ((match[0]?.length ?? 0) > 0) count += 1;
  }
  return count;
}

function renderInline(nodes: readonly MdInline[]): VNodeChild[] {
  const out: VNodeChild[] = [];
  for (const node of nodes) {
    switch (node.kind) {
      case "text":
        out.push(...breakNodes(splitOnTerm(node.text, renderMatcher)));
        break;
      case "code":
        out.push(h("code", { class: "md-code" }, segNodes(splitOnTerm(node.text, renderMatcher))));
        break;
      case "math":
        out.push(
          h("span", {
            class: node.display ? "md-math md-math-display" : "md-math",
            innerHTML: renderTex(node.tex, node.display),
          }),
        );
        break;
      case "strong":
        out.push(h("strong", renderInline(node.children)));
        break;
      case "em":
        out.push(h("em", renderInline(node.children)));
        break;
      case "del":
        out.push(h("del", renderInline(node.children)));
        break;
      case "link":
        out.push(
          h(
            "a",
            {
              class: "md-link",
              href: "#",
              title: node.href,
              onClick: (e) => openLink(e, node.href),
            },
            renderInline(node.children),
          ),
        );
        break;
    }
  }
  return out;
}

function renderList(list: MdListBlock): VNode {
  const children = list.items.map((item: MdListItem) => {
    const kids = [h("span", { class: "md-li" }, renderInline(item.inline))];
    if (item.sublist) kids.push(renderList(item.sublist));
    return h("li", kids);
  });
  return h(
    list.ordered ? "ol" : "ul",
    { class: "md-list", start: list.ordered && list.start !== 1 ? list.start : undefined },
    children,
  );
}

function renderBlock(block: MdBlock): VNode {
  switch (block.kind) {
    case "paragraph":
      return h("p", { class: "md-p" }, renderInline(block.inline));
    case "heading":
      return h(`h${Math.min(block.level, 6)}`, { class: "md-h" }, renderInline(block.inline));
    case "code": {
      // Block-relative current index: how many marks this message emitted
      // before the block, against the current row-relative ordinal.
      const currentMarkIndex = findCurrentOrdinal >= 0 ? findCurrentOrdinal - markOrdinal : -1;
      const vnode = h(CodeBlock, {
        lang: block.lang,
        code: block.code,
        segs: splitOnTerm(block.code, renderMatcher),
        currentMarkIndex,
      });
      // CodeBlock renders marks in its own component, so advance this walk's
      // ordinal here to keep later inline marks aligned with the same stream.
      markOrdinal += countSegHits(block.code);
      return vnode;
    }
    case "mathBlock":
      return h("div", { class: "md-math md-math-display", innerHTML: renderTex(block.tex, true) });
    case "hr":
      return h("hr", { class: "md-hr" });
    case "quote":
      return h("blockquote", { class: "md-quote" }, block.children.map(renderBlock));
    case "list":
      return renderList(block);
    case "table": {
      const cell = (tag: "th" | "td", inline: readonly MdInline[], i: number): VNode =>
        h(tag, { class: "md-td", style: { textAlign: block.align[i] ?? "left" } }, [
          renderInline(inline),
        ]);
      return h("div", { class: "md-table-wrap" }, [
        h("table", { class: "md-table" }, [
          h("thead", [
            h(
              "tr",
              block.head.map((c, i) => cell("th", c, i)),
            ),
          ]),
          h(
            "tbody",
            block.rows.map((row) =>
              h(
                "tr",
                row.map((c, i) => cell("td", c, i)),
              ),
            ),
          ),
        ]),
      ]);
    }
  }
}

export const MarkdownView = defineComponent({
  name: "MarkdownView",
  props: {
    source: { type: String, default: "" },
    /** Render as the user's own prompt: downgrade headings/tables/math to
     *  plain content (downgradeUserBlocks) instead of reply typography. */
    user: { type: Boolean, default: false },
    /** Which of THIS row's find marks is the current hit (branch-context's
     *  pane passes it; -1/undefined = none). The renderer counts its own
     *  marks per walk — one instance renders one message row, so the
     *  per-instance ordinal is exactly the row-relative index. */
    currentMarkIndex: { type: Number, default: -1 },
  },
  setup(props) {
    const inFindScope = inject(FIND_SCOPE, false);
    // Re-parsing per render is O(reply length) with a tiny constant — fine
    // even for every streamed frame of a long reply. Reading findMatcher
    // inside the walk ties every message row to the find bar: a query change
    // re-marks them all in the same patch pass.
    return () => {
      const blocks = parseMarkdown(props.source);
      // Outside a message list nothing marks, so the find terms are not even
      // read: a query change no longer re-renders the surfaces it cannot touch.
      renderMatcher = inFindScope ? findMatcher.value : null;
      findCurrentOrdinal = props.currentMarkIndex;
      markOrdinal = 0;
      const tree = h(
        "div",
        { class: "md" },
        (props.user ? downgradeUserBlocks(blocks) : blocks).map(renderBlock),
      );
      findCurrentOrdinal = -1;
      return tree;
    };
  },
});
