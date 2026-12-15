/**
 * Find-in-pane: the pure half of the branch-context find bar.
 *
 * The canvas story search matches raw markdown (turn-search.ts); the pane
 * renders that markdown through markdown.ts's block tree, so a raw-text hit
 * can land on syntax ("**Vin**cristine") or inside math and never become
 * visible text. The pane's counter therefore counts what actually renders:
 * every text and code chunk the render walk will emit, matched on the
 * ORIGINAL string through a fresh case-insensitive regex. Matching via
 * `toLowerCase` indexes — the way message-search.ts does — would corrupt
 * offsets for characters whose lowercase form changes length (İ → i̇), so
 * the regex works on the source and offsets stay position-correct.
 *
 * markdown-view walks the same chunks to render `mark.pf-hit` spans, so the
 * counter and the DOM agree by construction; the GUI test pins that parity.
 *
 * Parse cache: countMessageMatches re-parses every message on every keystroke
 * (O(branch × reply) per character typed). Message row objects stay stable
 * between query changes, so a WeakMap reuses parsed blocks without an
 * eviction policy or hash collisions; replaced rows are collected naturally.
 */

import type { Turn } from "../../shared/turns";
import { downgradeUserBlocks, type MdBlock, type MdInline, parseMarkdown } from "./markdown";

/** Minimal message surface the find walk reads. */
export interface FindMessage {
  readonly role: string;
  readonly text: string;
  readonly id?: string;
}

/** One rendered chunk of text: a highlight span, or plain text around one. */
export interface TextSeg {
  text: string;
  hit: boolean;
}

const REGEX_META = /[.*+?^${}()|[\]\\]/g;

/**
 * Case-insensitive matcher for a whitespace-separated term list (same AND
 * splitting the canvas search uses; here the terms alternate — each chunk
 * highlights whichever terms it contains). null for a blank query: no
 * matcher, no marks, count 0.
 */
export function findTermRegex(query: string): RegExp | null {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return null;
  const body = terms.map((term) => term.replace(REGEX_META, "\\$&")).join("|");
  return new RegExp(body, "gi");
}

/** Split one renderable chunk on the matcher; offsets stay in source units. */
export function splitOnTerm(text: string, re: RegExp | null): TextSeg[] {
  if (!re || text === "") return [{ text, hit: false }];
  const segs: TextSeg[] = [];
  let last = 0;
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0;
    const length = match[0]?.length ?? 0;
    if (length === 0) continue;
    if (index > last) segs.push({ text: text.slice(last, index), hit: false });
    segs.push({ text: text.slice(index, index + length), hit: true });
    last = index + length;
  }
  if (last < text.length) segs.push({ text: text.slice(last), hit: false });
  return segs;
}

function countInText(text: string, re: RegExp): number {
  let count = 0;
  for (const match of text.matchAll(re)) {
    if ((match[0]?.length ?? 0) > 0) count += 1;
  }
  return count;
}

function countInline(nodes: readonly MdInline[], re: RegExp): number {
  let count = 0;
  for (const node of nodes) {
    if (node.kind === "text" || node.kind === "code") {
      count += countInText(node.text, re);
    } else if (
      node.kind === "strong" ||
      node.kind === "em" ||
      node.kind === "del" ||
      node.kind === "link"
    ) {
      count += countInline(node.children, re);
    }
    // math spans render through KaTeX — a hit inside the TeX is not visible
    // text, so it stays uncounted (the render walk skips it the same way).
  }
  return count;
}

function countBlocks(blocks: readonly MdBlock[], re: RegExp): number {
  let count = 0;
  for (const block of blocks) {
    switch (block.kind) {
      case "paragraph":
      case "heading":
        count += countInline(block.inline, re);
        break;
      case "code":
        count += countInText(block.code, re);
        break;
      case "quote":
        count += countBlocks(block.children, re);
        break;
      case "list":
        for (const item of block.items) {
          count += countInline(item.inline, re);
          if (item.sublist) count += countBlocks([item.sublist], re);
        }
        break;
      case "table":
        for (const cell of block.head) count += countInline(cell, re);
        for (const row of block.rows) {
          for (const cell of row) count += countInline(cell, re);
        }
        break;
      case "mathBlock":
      case "hr":
        break;
    }
  }
  return count;
}

/** Highlightable matches in one message's rendered surface: its markdown
 *  text — downgraded the way user prompts render — never tool chips or
 *  thinking folds, which the pane cannot scroll a highlight onto. */
export function countMessageMatches(message: FindMessage, re: RegExp | null): number {
  if (!re || message.text.trim() === "") return 0;
  const blocks = parseForCount(message);
  return blocks ? countBlocks(blocks, re) : 0;
}

/**
 * One find ordinal → where its mark renders: the message row it sits on
 * (index into the pane's rows) and which of that row's marks it is. The
 * pane renders each row as one MarkdownView instance, so the row-relative
 * mark index is exactly what the renderer needs to flag pf-current — a
 * module-level counter cannot know its position among sibling instances.
 * null when the ordinal points past the rendered rows (a hit whose text is
 * not visible — none by construction, since the counts walk the same
 * chunks).
 */
export function locateMessageMatch(
  messages: readonly (FindMessage & { id: string })[],
  ordinal: number,
  re: RegExp | null,
): { rowIndex: number; markIndex: number } | null {
  if (!re || ordinal < 0) return null;
  let seen = 0;
  for (const [rowIndex, message] of messages.entries()) {
    const count = countMessageMatches(message, re);
    if (ordinal < seen + count) return { rowIndex, markIndex: ordinal - seen };
    seen += count;
  }
  return null;
}

/** Per-turn highlight counts, one entry per turn in branch order — the find
 *  bar's navigation map: where each turn's matches start and where stepping
 *  past a turn's last match lands. `messages` needs id+role+text (the id for
 *  the turn-range split, the role to pick the user-prompt downgrade). */
export function countTurnMatches(
  messages: readonly (FindMessage & { id: string })[],
  turns: Turn[],
  re: RegExp | null,
): number[] {
  if (!re) return turns.map(() => 0);
  // Index message ids once. turnMessageRange used to find each user row from
  // the top of the whole message list (O(turns × messages)) on every keypress.
  const messageIndex = new Map<string, number>();
  for (const [index, message] of messages.entries()) messageIndex.set(message.id, index);
  const counts = new Array<number>(turns.length).fill(0);
  const starts = turns.map((turn) =>
    turn.messageId ? messageIndex.get(turn.messageId) : undefined,
  );
  const ends = new Array<number>(turns.length).fill(messages.length);
  let nextStart = messages.length;
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    ends[i] = nextStart;
    const start = starts[i];
    if (start !== undefined) nextStart = start;
  }
  for (let turnIndex = 0; turnIndex < turns.length; turnIndex += 1) {
    const turn = turns[turnIndex];
    if (!turn?.messageId) continue;
    const start = starts[turnIndex];
    if (start === undefined) continue;
    const end = ends[turnIndex] ?? messages.length;
    let count = 0;
    for (let i = start; i < end; i += 1) {
      const message = messages[i];
      if (message) count += countMessageMatches(message, re);
    }
    counts[turnIndex] = count;
  }
  return counts;
}

// ── parse cache ──────────────────────────────────────────────────────

interface ParsedEntry {
  text: string;
  role: string;
  /** role-aware downgraded blocks — the exact input to countBlocks */
  blocks: MdBlock[];
}

// Message row objects are stable between find-query changes and replaced on
// reload/stream updates. A WeakMap is both exact (no sampled-hash collisions)
// and self-cleaning when rows are replaced or evicted from session state.
const parsedMessages = new WeakMap<object, ParsedEntry>();

function parseForCount(message: FindMessage): MdBlock[] | null {
  if (message.text.trim() === "") return null;
  const cached = parsedMessages.get(message);
  if (cached?.text === message.text && cached.role === message.role) return cached.blocks;
  const blocks = parseMarkdown(message.text);
  const downgraded = message.role === "user" ? downgradeUserBlocks(blocks) : blocks;
  parsedMessages.set(message, { text: message.text, role: message.role, blocks: downgraded });
  return downgraded;
}
