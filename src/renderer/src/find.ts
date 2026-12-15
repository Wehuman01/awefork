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
 */

import { type Turn, turnMessageRange } from "../../shared/turns";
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
  const blocks = parseMarkdown(message.text);
  return countBlocks(message.role === "user" ? downgradeUserBlocks(blocks) : blocks, re);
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
  return turns.map((turn) => {
    if (!turn.messageId) return 0;
    const range = turnMessageRange(messages, turn.messageId);
    if (!range) return 0;
    let count = 0;
    for (let i = range.start; i < range.end; i += 1) {
      const message = messages[i];
      if (message) count += countMessageMatches(message, re);
    }
    return count;
  });
}
