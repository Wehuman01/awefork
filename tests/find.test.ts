import { describe, expect, it } from "vitest";
import {
  countMessageMatches,
  countTurnMatches,
  findTermRegex,
  locateMessageMatch,
  splitOnTerm,
} from "../src/renderer/src/find";
import { buildTurns } from "../src/shared/turns";
import type { ChatMessage } from "../src/shared/types";

function message(id: string, role: "user" | "assistant", text: string): ChatMessage {
  return {
    id,
    role,
    text,
    thinking: "",
    toolNames: [],
    modelId: null,
    providerId: null,
    variant: null,
    attachmentNames: [],
    createdAt: 0,
    completedAt: null,
    finish: null,
    outputTokens: null,
    error: null,
  };
}

describe("findTermRegex", () => {
  it("returns null for blank queries", () => {
    expect(findTermRegex("")).toBeNull();
    expect(findTermRegex("   ")).toBeNull();
  });

  it("splits on whitespace like the canvas search does", () => {
    const re = findTermRegex("  Vincristine   IC50 ");
    expect(re?.source).toContain("vincristine");
    expect(re?.source).toContain("ic50");
  });

  it("escapes regex metacharacters", () => {
    const re = findTermRegex("0.8–200 (nM)");
    // The query splits on whitespace, so the text matches as two term hits.
    expect(splitOnTerm("range 0.8–200 (nM) holds", re)).toEqual([
      { text: "range ", hit: false },
      { text: "0.8–200", hit: true },
      { text: " ", hit: false },
      { text: "(nM)", hit: true },
      { text: " holds", hit: false },
    ]);
  });

  it("survives the Turkish dotted İ when matching ic50", () => {
    // lowercase() maps İ to i̇ (two chars); a lowercase-index matcher would
    // misplace every offset after it. The regex works on the source string.
    const re = findTermRegex("IC50");
    const text = "İstanbul IC50 data";
    const segs = splitOnTerm(text, re);
    expect(segs.some((seg) => seg.hit && seg.text === "IC50")).toBe(true);
  });
});

describe("splitOnTerm", () => {
  it("returns one plain segment when no matcher or no match", () => {
    expect(splitOnTerm("plain", null)).toEqual([{ text: "plain", hit: false }]);
    const re = findTermRegex("zzz");
    expect(splitOnTerm("plain", re)).toEqual([{ text: "plain", hit: false }]);
  });

  it("splits on every occurrence, case-insensitively", () => {
    const segs = splitOnTerm("IC50 ic50 Ic50", findTermRegex("ic50"));
    expect(segs.filter((seg) => seg.hit).map((seg) => seg.text)).toEqual(["IC50", "ic50", "Ic50"]);
  });
});

describe("countMessageMatches", () => {
  it("counts visible text across paragraph and table cells", () => {
    const md = "Vincristine 预试\n\n| 药物 | 证据 |\n|---|---|\n| Vincristine | nM 级 |";
    expect(countMessageMatches({ role: "assistant", text: md }, findTermRegex("vincristine"))).toBe(
      2,
    );
  });

  it("counts fenced code and inline code", () => {
    const md = "run `IC50 fit`\n\n```ts\nconst ic50 = 3; // IC50\n```";
    expect(countMessageMatches({ role: "assistant", text: md }, findTermRegex("ic50"))).toBe(3);
  });

  it("sees through strong/em/link children", () => {
    const md = "**Vincristine** and _Vincristine_ and [Vincristine](https://x)";
    expect(countMessageMatches({ role: "assistant", text: md }, findTermRegex("vincristine"))).toBe(
      3,
    );
  });

  it("ignores math spans (KaTeX output, not scrollable text)", () => {
    const md = "$IC50$ and \\[IC50\\] stay uncounted; IC50 here counts";
    expect(countMessageMatches({ role: "assistant", text: md }, findTermRegex("ic50"))).toBe(1);
  });

  it("does not count markdown syntax leftovers, only rendered text", () => {
    // The heading downgrade renders "Plan" as bold text; the ## marks are
    // syntax and never enter the chunk walk.
    const md = "## Vincristine plan";
    expect(countMessageMatches({ role: "assistant", text: md }, findTermRegex("vincristine"))).toBe(
      1,
    );
    const hashHits = countMessageMatches({ role: "assistant", text: md }, findTermRegex("#"));
    expect(hashHits).toBe(0);
  });

  it("downgrades user prompts so table pipes do not fake hits", () => {
    // A user prompt with a table renders flattened; the walk must count the
    // same surface the DOM shows.
    const md = "| Vincristine | 证据 |";
    expect(countMessageMatches({ role: "user", text: md }, findTermRegex("vincristine"))).toBe(1);
  });

  it("returns 0 for blank text or a null matcher", () => {
    expect(countMessageMatches({ role: "assistant", text: "  " }, findTermRegex("x"))).toBe(0);
    expect(countMessageMatches({ role: "assistant", text: "IC50" }, null)).toBe(0);
  });
});

describe("countTurnMatches", () => {
  it("maps per-turn counts in branch order", () => {
    const messages = [
      message("u1", "user", "Vincristine 预试范围"),
      message("u1-r", "assistant", "Vincristine 是 nM 级活性。"),
      message("u2", "user", "Bortezomib 呢？"),
      message("u2-r", "assistant", "Bortezomib 也是。"),
    ];
    const turns = buildTurns("s", messages);
    const counts = countTurnMatches(messages, turns, findTermRegex("vincristine"));
    expect(counts).toEqual([2, 0]);
  });
});

describe("locateMessageMatch", () => {
  const messages = [
    message("u1", "user", "Vincristine 和 Vincristine"),
    message("u1-r", "assistant", "nM 级活性"),
    message("u2", "user", "Bortezomib 加 Vincristine"),
  ];

  it("places ordinals on the right row and mark within it", () => {
    const re = findTermRegex("vincristine");
    expect(locateMessageMatch(messages, 0, re)).toEqual({ rowIndex: 0, markIndex: 0 });
    expect(locateMessageMatch(messages, 1, re)).toEqual({ rowIndex: 0, markIndex: 1 });
    expect(locateMessageMatch(messages, 2, re)).toEqual({ rowIndex: 2, markIndex: 0 });
  });

  it("returns null past the last match or with no matcher", () => {
    expect(locateMessageMatch(messages, 3, findTermRegex("vincristine"))).toBeNull();
    expect(locateMessageMatch(messages, 0, null)).toBeNull();
    expect(locateMessageMatch(messages, -1, findTermRegex("x"))).toBeNull();
  });

  it("keeps row ordinals in source order across inline and fenced code", () => {
    const source = "hit before\n\n```ts\nhit in code\n```\n\nafter hit";
    const row = { ...message("mixed", "assistant", source), id: "mixed" };
    const matcher = findTermRegex("hit");
    expect(countMessageMatches(row, matcher)).toBe(3);
    expect(locateMessageMatch([row], 0, matcher)).toEqual({ rowIndex: 0, markIndex: 0 });
    expect(locateMessageMatch([row], 1, matcher)).toEqual({ rowIndex: 0, markIndex: 1 });
    expect(locateMessageMatch([row], 2, matcher)).toEqual({ rowIndex: 0, markIndex: 2 });
  });
});
