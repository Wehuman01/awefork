import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AweforkApi } from "../src/shared/awefork-api";
import type { BackendCapabilities, BackendId } from "../src/shared/backend";
import type { TurnNode } from "../src/shared/canvas-graph";
import type { ChatMessage, ModelChoice, SessionSummary } from "../src/shared/types";
import { createDiagnosticsMock } from "./helpers/diagnostics-mock";
import { createOverviewCacheMock, createOverviewLedgerMock } from "./helpers/overview-ledger-mock";

/**
 * Where a landing goes once its flow's awaits have returned. A fork copy, an
 * export, a message load — each takes as long as the story is big, and the
 * user can click another tab inside that window. The landing then belongs to
 * the tab it started from: it must not take over the tab the user moved to
 * (the story there dropped out of the strip), nor stamp another story's turn
 * onto it. Deleting and undoing follow the same rule — one story, one tab.
 * Three root stories in three tabs, against the real state singleton with a
 * scripted window.awefork whose slow calls wait on a gate.
 */

const base: SessionSummary = {
  id: "",
  title: "",
  directory: "/demo/shop",
  parentSessionId: null,
  origin: "root",
  createdAt: 1,
  updatedAt: 1,
};

/** Boot picks the newest story for the first tab: story-c. */
const STORY_C: SessionSummary = { ...base, id: "story-c", title: "丙", updatedAt: 3 };
const STORY_B: SessionSummary = { ...base, id: "story-b", title: "乙", updatedAt: 2 };
const STORY_A: SessionSummary = { ...base, id: "story-a", title: "甲", updatedAt: 1 };

/** A branch of story-a: where the selection lands once story-a is deleted. */
const BRANCH_A: SessionSummary = {
  ...base,
  id: "branch-a",
  title: "甲的分支",
  parentSessionId: STORY_A.id,
  origin: "fork",
  createdAt: 2,
  updatedAt: 2,
};

const FORK_A: SessionSummary = {
  ...base,
  id: "fork-a",
  title: "甲的分支",
  parentSessionId: STORY_A.id,
  origin: "fork",
  createdAt: 4,
  updatedAt: 4,
};

const EXPORT_A: SessionSummary = { ...base, id: "export-a", title: "甲的副本", updatedAt: 4 };
const CREATED: SessionSummary = { ...base, id: "created", title: "新会话", updatedAt: 5 };

const MODEL: ModelChoice = { providerId: "demo", modelId: "first" };

const CAPABILITIES: BackendCapabilities = {
  deleteMessage: true,
  deleteSession: true,
  attachments: true,
  fileChanges: false,
  compress: true,
  exportBranch: true,
};

function row(id: string, role: "user" | "assistant", text: string): ChatMessage {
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
    createdAt: 1,
    completedAt: role === "assistant" ? 1 : null,
    finish: role === "assistant" ? "stop" : null,
    outputTokens: null,
    error: null,
  };
}

/** Two turns: the "u1" turn is mid-story, the "u2" turn is the tip. */
const ROWS_A: ChatMessage[] = [
  row("u1", "user", "第一问"),
  row("a1", "assistant", "第一答"),
  row("u2", "user", "第二问"),
  row("a2", "assistant", "第二答"),
];

const ROWS_B: ChatMessage[] = [row("m1", "user", "乙的问题"), row("r1", "assistant", "乙的回答")];
const ROWS_C: ChatMessage[] = [row("c1", "user", "丙的问题"), row("c2", "assistant", "丙的回答")];

function turnNode(sessionId: string, messageId: string): TurnNode {
  return {
    id: `${sessionId}:${messageId}`,
    kind: "turn",
    sessionId,
    messageId,
    title: "",
    preview: "",
    toolNames: [],
    modelIds: [],
    model: null,
    createdAt: 1,
    durationMs: null,
    outputTokens: 0,
    error: null,
    col: 0,
    row: 0,
    x: 0,
    y: 0,
    height: 100,
  };
}

interface Gate {
  wait: Promise<void>;
  entered: () => void;
}

let gates: Map<string, Gate[]> = new Map();

/** One slow call of `key`: the next one waits here until `release`. */
function hold(key: string): { entered: Promise<void>; release: () => void } {
  let enter = (): void => {};
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  let open = (): void => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  gates.set(key, [...(gates.get(key) ?? []), { wait, entered: enter }]);
  return { entered, release: open };
}

async function through(key: string): Promise<void> {
  const next = gates.get(key)?.shift();
  if (!next) return;
  next.entered();
  await next.wait;
}

async function bootState(sessions: SessionSummary[]) {
  vi.resetModules();
  gates = new Map();
  const histories = new Map<string, ChatMessage[]>([
    [`codex:${STORY_A.id}`, structuredClone(ROWS_A)],
    [`codex:${STORY_B.id}`, structuredClone(ROWS_B)],
    [`codex:${STORY_C.id}`, structuredClone(ROWS_C)],
    [`codex:${BRANCH_A.id}`, structuredClone(ROWS_A)],
  ]);
  const listed: SessionSummary[] = [...sessions];
  const api = {
    ready: async () => ({ ok: true }),
    sessions: async () => ({ sessions: [...listed], lineage: {} }),
    messages: async (_backend: BackendId, id: string) => {
      await through(`messages:${id}`);
      return structuredClone(histories.get(`codex:${id}`) ?? []);
    },
    models: async () => [MODEL],
    messageAttachments: async () => [],
    createSession: async () => {
      await through("create");
      listed.push(CREATED);
      histories.set(`codex:${CREATED.id}`, structuredClone(ROWS_C));
      return CREATED;
    },
    fork: async () => {
      await through("fork");
      listed.push(FORK_A);
      histories.set(`codex:${FORK_A.id}`, structuredClone(ROWS_A));
      return FORK_A;
    },
    exportSession: async () => {
      await through("export");
      listed.push(EXPORT_A);
      histories.set(`codex:${EXPORT_A.id}`, structuredClone(ROWS_A));
      return EXPORT_A;
    },
    compressSession: async () => {},
    prompt: async () => {},
    deleteSession: async () => [],
    deleteMessage: async () => {},
    abort: async () => {},
    respondInteraction: async () => {},
    renameSession: async () => {},
    openSessionTerminal: async () => ({ ok: true }),
    pins: async () => [],
    togglePin: async () => [],
    dirs: async () => [],
    pickDirectory: async () => null,
    trash: async () => [],
    trashAdd: async (_backend: BackendId, id: string, title: string) => [{ id, title }],
    trashRemove: async () => {
      await through("trashRemove");
      return [];
    },
    archive: async () => ({ sessions: [], directories: [] }),
    archiveAdd: async (_backend: BackendId, kind: "session" | "directory", key: string) => {
      await through("archiveAdd");
      return kind === "session"
        ? { sessions: [{ id: key, archivedAt: 1 }], directories: [] }
        : { sessions: [], directories: [{ path: key, archivedAt: 1 }] };
    },
    archiveRemove: async () => ({ sessions: [], directories: [] }),
    composer: async () => null,
    saveComposer: async () => {},
    backends: async () => ({
      selected: "codex",
      backends: [
        { id: "codex", label: "codex", installed: true, version: null, versionWarning: null },
      ],
    }),
    selectBackend: async () => ({ ok: true }),
    openAgentWindow: async () => ({ ok: true }),
    requestAgentNavigate: async () => ({ ok: true }),
    onAgentNavigate: () => () => {},
    agentNavigateReady: async () => false,
    capabilities: async () => structuredClone(CAPABILITIES),
    openPath: async () => ({ ok: true }),
    openExternal: async () => {},
    convertDocument: async () => "",
    checkUpdates: async () => ({ currentVersion: "0.5.9", latest: null, updateAvailable: false }),
    skipUpdate: async () => ({ ok: true }),
    openRelease: async () => ({ ok: true }),
    fileChanges: async () => null,
    fileChangeDiff: async () => null,
    onEvent: () => () => {},
    ...createOverviewLedgerMock(),
    ...createOverviewCacheMock(),
    ...createDiagnosticsMock(),
  } as unknown as AweforkApi;
  (globalThis as unknown as { window: { awefork: AweforkApi; confirm: () => boolean } }).window = {
    awefork: api,
    confirm: () => true,
  };
  const state = await import("../src/renderer/src/state");
  await state.init();
  return state;
}

type State = Awaited<ReturnType<typeof bootState>>;
type Tab = State["store"]["canvasTabs"][number];

const tabOf = (state: State, sessionId: string): Tab => {
  const tab = state.store.canvasTabs.find((t) => t.selectedId === sessionId);
  if (!tab) throw new Error(`harness: no tab shows ${sessionId}`);
  return tab;
};

/** [story-c][story-b][story-a], story-a's tab active. */
async function threeTabs() {
  const state = await bootState([STORY_A, STORY_B, STORY_C]);
  await state.openCanvasTab(STORY_B.id);
  await state.openCanvasTab(STORY_A.id);
  return {
    state,
    tabA: tabOf(state, STORY_A.id),
    tabB: tabOf(state, STORY_B.id),
    tabC: tabOf(state, STORY_C.id),
  };
}

/** The strip as one line: each tab's story, then the active tab and selection. */
const strip = (state: State): string =>
  `${state.store.canvasTabs.map((t) => `[${t.selectedId ?? "BLANK"}]`).join("")} active=${
    state.store.activeCanvasTabId
  } selected=${state.store.selectedId}`;

/** The state singleton's own history module (a top-level import would be another copy). */
const historyOf = async () => await import("../src/renderer/src/history");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("confirm", () => true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a landing after an await goes to the tab it started from", () => {
  it("a forked send parks on its story's tab instead of taking over the tab clicked meanwhile", async () => {
    const { state, tabA, tabC } = await threeTabs();
    state.openDraft(turnNode(STORY_A.id, "u1")); // mid-story: the send forks
    state.setDraftText("接着这一轮聊");

    const slow = hold("fork");
    const sending = state.sendDraft();
    await slow.entered; // the server is still copying the story…
    await state.activateCanvasTab(tabC.id); // …and the user moves on to story-c
    slow.release();
    await sending;

    expect(strip(state)).toBe(`[story-c][story-b][fork-a] active=${tabC.id} selected=story-c`);
    // Back on the story's tab, the fork is what the user lands on.
    await state.activateCanvasTab(tabA.id);
    expect(state.store.selectedId).toBe(FORK_A.id);
  });

  it("a compressed branch parks on its story's tab", async () => {
    const { state, tabC } = await threeTabs();
    const pending = state.compressSession(STORY_A.id, "u1");
    for (let i = 0; i < 50 && !state.store.compressAsk; i += 1) await Promise.resolve();
    state.answerCompressAsk(MODEL);

    const slow = hold("fork");
    await slow.entered; // the fork's copy is in flight…
    await state.activateCanvasTab(tabC.id); // …and the user moves on
    slow.release();
    await pending;

    expect(strip(state)).toBe(`[story-c][story-b][fork-a] active=${tabC.id} selected=story-c`);
  });

  it("an exported copy parks on its story's tab", async () => {
    const { state, tabC } = await threeTabs();
    const slow = hold("export");
    const pending = state.exportSessionAt(STORY_A.id, null);
    await slow.entered; // the export copy is in flight…
    await state.activateCanvasTab(tabC.id); // …and the user moves on
    slow.release();
    await pending;

    // A detached copy is a story of its own: the tab re-roots on it.
    expect(strip(state)).toBe(`[story-c][story-b][export-a] active=${tabC.id} selected=story-c`);
    expect(tabOf(state, EXPORT_A.id).rootId).toBe(EXPORT_A.id);
  });

  it("stays in place while the user is still on the story's tab", async () => {
    const { state, tabA } = await threeTabs();
    state.openDraft(turnNode(STORY_A.id, "u1"));
    state.setDraftText("接着这一轮聊");
    const slow = hold("fork");
    const sending = state.sendDraft();
    await slow.entered;
    slow.release();
    await sending;

    expect(state.store.activeCanvasTabId).toBe(tabA.id);
    expect(state.store.selectedId).toBe(FORK_A.id);
  });
});

describe("a turn selection after a message load", () => {
  it("a card of another story parks its turn on that story's tab", async () => {
    const { state, tabA, tabB, tabC } = await threeTabs();
    state.selectTurnByMessageId("u1"); // story-a's tab is reading its first turn

    const slow = hold(`messages:${STORY_B.id}`);
    const picking = state.selectTurn(turnNode(STORY_B.id, "m1"), { focusCanvas: true });
    await slow.entered; // story-b's tab is switching in, its story still loading…
    await state.activateCanvasTab(tabC.id); // …and the user moves on to story-c
    slow.release();
    await picking;

    // story-c's tab carries no turn of story-b, and the canvas was not asked
    // to center on a card of another story.
    expect(strip(state)).toBe(`[story-c][story-b][story-a] active=${tabC.id} selected=story-c`);
    expect(tabC.selectedTurnId).toBeNull();
    expect(tabA.selectedTurnId).toBe(`${STORY_A.id}:u1`);
    expect(state.store.turnJumpRequest).toBeNull();
    expect(tabB.selectedTurnId).toBe(`${STORY_B.id}:m1`);

    await state.activateCanvasTab(tabB.id);
    expect(state.store.selectedTurnId).toBe(`${STORY_B.id}:m1`);
  });

  it("a card of another story reaches that story's tab instead of becoming a second one", async () => {
    const { state, tabA, tabB } = await threeTabs();

    await state.selectTurn(turnNode(STORY_B.id, "m1"), { focusCanvas: true });

    // One story, one tab: story-b was open beside story-a, so the selection
    // switched to its tab and left story-a's alone.
    expect(state.store.activeCanvasTabId).toBe(tabB.id);
    expect(state.store.selectedId).toBe(STORY_B.id);
    expect(state.store.selectedTurnId).toBe(`${STORY_B.id}:m1`);
    expect(tabA.selectedId).toBe(STORY_A.id);
    expect(state.store.canvasTabs).toHaveLength(3);
  });

  it("a search hit parks its turn on the hit's story when the user clicked back", async () => {
    const { state, tabA, tabB } = await threeTabs();
    state.selectTurnByMessageId("u1"); // story-a's tab is reading its first turn

    const slow = hold(`messages:${STORY_B.id}`);
    const jumping = state.jumpToMessage(STORY_B.id, "m1");
    await slow.entered; // the hit's story is still loading…
    await state.activateCanvasTab(tabA.id); // …and the user goes back to story-a
    slow.release();
    await jumping;

    expect(state.store.selectedTurnId).toBe(`${STORY_A.id}:u1`);
    expect(tabA.selectedTurnId).toBe(`${STORY_A.id}:u1`);
    expect(state.store.turnJumpRequest).toBeNull();
    expect(tabB.selectedTurnId).toBe(`${STORY_B.id}:m1`);
  });
});

describe("delete and undo with tabs", () => {
  it("deleting a story another tab's story neighbours switches there and closes the emptied tab", async () => {
    const { state, tabB } = await threeTabs();

    await state.deleteSession(STORY_A.id);

    // One story, one tab: story-b keeps its own tab, story-a's is gone.
    expect(strip(state)).toBe(`[story-c][story-b] active=${tabB.id} selected=story-b`);
    expect(state.store.canvasTabs).toHaveLength(2);
  });

  it("deleting a story that lands on a branch nobody else shows keeps the tab", async () => {
    const state = await bootState([STORY_A, BRANCH_A, STORY_C]);
    await state.openCanvasTab(STORY_A.id);
    const home = tabOf(state, STORY_A.id);

    await state.deleteSession(STORY_A.id);

    expect(strip(state)).toBe(`[story-c][branch-a] active=${home.id} selected=branch-a`);
    expect(state.store.canvasTabs).toHaveLength(2);
  });

  it("undo walks back in place while the user is still on the tab the story was deleted from", async () => {
    const state = await bootState([STORY_A, BRANCH_A, STORY_C]);
    await state.openCanvasTab(STORY_A.id);
    const home = tabOf(state, STORY_A.id);
    await state.deleteSession(STORY_A.id);
    expect(home.selectedId).toBe(BRANCH_A.id);

    const { undoSteps } = await historyOf();
    await undoSteps();

    expect(strip(state)).toBe(`[story-c][story-a] active=${home.id} selected=story-a`);
  });

  it("undo after a move to another tab opens the story in a tab of its own", async () => {
    const { state, tabC } = await threeTabs();
    await state.deleteSession(STORY_A.id); // closes story-a's tab, lands on story-b's
    await state.activateCanvasTab(tabC.id);
    const { undoSteps } = await historyOf();

    const slow = hold("trashRemove");
    const undoing = undoSteps();
    await slow.entered; // the trash write is in flight…
    expect(state.store.activeCanvasTabId).toBe(tabC.id);
    slow.release();
    await undoing;

    // story-c's tab is not taken over; the restored story opens beside it.
    expect(tabC.selectedId).toBe(STORY_C.id);
    expect(state.store.canvasTabs.filter((t) => t.selectedId === STORY_A.id)).toHaveLength(1);
    expect(state.store.selectedId).toBe(STORY_A.id);
    expect(state.store.activeCanvasTabId).not.toBe(tabC.id);
  });

  it("undo after a move follows the tab preference: in place with it off", async () => {
    const { state, tabC } = await threeTabs();
    const { settings } = await import("../src/renderer/src/settings");
    settings.canvas.sessionsInNewTab = false;
    await state.deleteSession(STORY_A.id);
    await state.activateCanvasTab(tabC.id);
    const { undoSteps } = await historyOf();

    await undoSteps();

    expect(strip(state)).toBe(`[story-a][story-b] active=${tabC.id} selected=story-a`);
  });
});

describe("tab snapshots follow hidden sessions and reading positions", () => {
  it("stepTurn writes the reading position back to the active tab", async () => {
    const { state, tabA } = await threeTabs();

    state.stepTurn(-1);

    expect(state.store.selectedTurnId).toBe(`${STORY_A.id}:u1`);
    expect(tabA.selectedTurnId).toBe(`${STORY_A.id}:u1`);
  });

  it("sendPanePrompt clears the reading position in the active tab too", async () => {
    const { state, tabA } = await threeTabs();
    state.selectTurnByMessageId("u1");

    await state.sendPanePrompt("继续");

    expect(state.store.selectedTurnId).toBeNull();
    expect(tabA.selectedTurnId).toBeNull();
  });

  it("soft-deleting an inactive story blanks its tab", async () => {
    const { state, tabA, tabB } = await threeTabs();
    await state.activateCanvasTab(tabA.id);

    await state.deleteSession(STORY_B.id);

    expect(state.visibleSessions.value.some((session) => session.id === STORY_B.id)).toBe(false);
    expect(tabB.selectedId).toBeNull();
    expect(tabB.selectedTurnId).toBeNull();
    expect(tabB.rootId).toBeNull();
    expect(state.store.selectedId).toBe(STORY_A.id);
  });

  it("archiving an inactive story blanks its tab", async () => {
    const { state, tabA, tabB } = await threeTabs();
    await state.activateCanvasTab(tabA.id);

    await state.archiveSession(STORY_B.id);

    expect(state.visibleSessions.value.some((session) => session.id === STORY_B.id)).toBe(false);
    expect(tabB.selectedId).toBeNull();
    expect(tabB.selectedTurnId).toBeNull();
    expect(tabB.rootId).toBeNull();
    expect(state.store.selectedId).toBe(STORY_A.id);
  });

  it("deleting a turn clears its reading position in the active tab", async () => {
    const { state, tabA } = await threeTabs();
    state.selectTurnByMessageId("u2");

    await state.deleteTurn(turnNode(STORY_A.id, "u2"));

    expect(state.store.selectedTurnId).toBeNull();
    expect(tabA.selectedTurnId).toBeNull();
  });

  it("archiving a directory does not replace a selection made in another directory", async () => {
    const otherOld: SessionSummary = {
      ...base,
      id: "other-old",
      title: "旧项目会话",
      directory: "/demo/other",
      updatedAt: 1,
    };
    const otherNew: SessionSummary = {
      ...base,
      id: "other-new",
      title: "新项目会话",
      directory: "/demo/other",
      updatedAt: 5,
    };
    const state = await bootState([STORY_A, STORY_B, STORY_C, otherOld, otherNew]);
    await state.selectSession(STORY_C.id);
    const slow = hold("archiveAdd");
    const pending = state.archiveDirectory(STORY_C.directory);
    await slow.entered;

    await state.switchDirectory("/demo/other");
    await state.selectSession(otherOld.id);
    slow.release();
    await pending;

    expect(state.store.selectedDirectory).toBe("/demo/other");
    expect(state.store.selectedId).toBe(otherOld.id);
  });

  it("deleting the last resident session leaves the active tab blank", async () => {
    const state = await bootState([STORY_C]);
    const { settings } = await import("../src/renderer/src/settings");
    settings.files.residentFolder = STORY_C.directory;
    await state.selectSession(STORY_C.id);
    const tab = state.store.canvasTabs.find((item) => item.id === state.store.activeCanvasTabId);

    await state.deleteSession(STORY_C.id);

    expect(state.store.selectedId).toBeNull();
    expect(tab?.selectedId).toBeNull();
    expect(tab?.selectedTurnId).toBeNull();
    expect(tab?.rootId).toBeNull();
  });
});

describe("createSession landing", () => {
  it("parks a new session beside the tab that started it when the user moves away", async () => {
    const { state, tabA, tabC } = await threeTabs();
    const slow = hold("create");
    const pending = state.createSession();
    await slow.entered;

    await state.activateCanvasTab(tabC.id);
    slow.release();
    await pending;

    expect(state.store.activeCanvasTabId).toBe(tabC.id);
    expect(state.store.selectedId).toBe(STORY_C.id);
    expect(tabA.selectedId).toBe(STORY_A.id);
    const created = tabOf(state, CREATED.id);
    expect(state.store.canvasTabs.indexOf(created)).toBe(state.store.canvasTabs.indexOf(tabA) + 1);
    expect(state.store.composerFocusRequest).toBeNull();
  });

  it("parks an in-place creation on the starting tab without taking over the current tab", async () => {
    const { state, tabA, tabC } = await threeTabs();
    const { settings } = await import("../src/renderer/src/settings");
    settings.canvas.sessionsInNewTab = false;
    const slow = hold("create");
    const pending = state.createSession();
    await slow.entered;

    await state.activateCanvasTab(tabC.id);
    slow.release();
    await pending;

    expect(state.store.activeCanvasTabId).toBe(tabC.id);
    expect(state.store.selectedId).toBe(STORY_C.id);
    expect(tabA.selectedId).toBe(CREATED.id);
    expect(tabA.rootId).toBe(CREATED.id);
    expect(state.store.composerFocusRequest).toBeNull();
  });
});

describe("overview jump", () => {
  it("reports an interrupted jump, not a missing session, when a tab was clicked during the load", async () => {
    const { state, tabA } = await threeTabs();
    state.openOverviewPanel();
    await vi.advanceTimersByTimeAsync(0);

    const slow = hold(`messages:${STORY_B.id}`);
    const jumping = state.jumpToOverviewSession("codex", STORY_B.id);
    await slow.entered; // the jump's story is still loading…
    await state.activateCanvasTab(tabA.id); // …and the user clicks back to story-a
    slow.release();

    expect(await jumping).toBe(false);
    expect(state.store.overview.open).toBe(true);
    expect(state.store.overview.error).toMatch(/已中断|interrupted/i);
  });
});
