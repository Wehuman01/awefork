import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AweforkApi } from "../src/shared/awefork-api";
import type { BackendId } from "../src/shared/backend";
import type { ChatMessage, LineageMap, SessionSummary } from "../src/shared/types";
import { createDiagnosticsMock } from "./helpers/diagnostics-mock";
import { createOverviewCacheMock, createOverviewLedgerMock } from "./helpers/overview-ledger-mock";

/**
 * Tab activation against a slow story. Same singleton-boot harness as the
 * canvas-tab tests, plus one knob: a hold on the scripted `messages`, so a
 * tab's message load can be kept in flight the way a 60 MB story is in the
 * real app.
 *
 * The incident: activateCanvasTab awaits the incoming tab's message load and
 * then reads a moved selection as a failed restore. A second tab clicked
 * inside that wait is what moved it — so the first tab, live the whole time,
 * parked blank as "New canvas", the tab returned to lost its reading turn,
 * and the blank was persisted.
 */

const STORY_A: SessionSummary = {
  id: "story-a",
  title: "排查登录",
  directory: "/demo/shop",
  parentSessionId: null,
  origin: "root",
  createdAt: 1_726_000_000_000,
  updatedAt: 1_726_000_000_000,
};

const STORY_B: SessionSummary = {
  id: "story-b",
  title: "排查支付",
  directory: "/demo/shop",
  parentSessionId: null,
  origin: "root",
  createdAt: 1_726_000_000_001,
  updatedAt: 1_726_000_000_001,
};

function rowsFor(sessionId: string): ChatMessage[] {
  return [
    {
      id: "m1",
      role: "user",
      text: `${sessionId} 的问题`,
      thinking: "",
      toolNames: [],
      modelId: null,
      providerId: null,
      variant: null,
      attachmentNames: [],
      createdAt: 1,
      completedAt: 1,
      finish: null,
      outputTokens: null,
      error: null,
    },
  ];
}

/** One load held open: announced when reached, released by the test. */
interface Hold {
  gate: Promise<void>;
  announce: () => void;
}

/** Open holds per session id; each `messages` call for an id consumes one. */
let holds: Map<string, Hold[]> = new Map();

/** Hold the next load of `sessionId` open until `release` is called. */
function hold(sessionId: string): { entered: Promise<void>; release: () => void } {
  let open = (): void => {};
  let announce = (): void => {};
  const entered = new Promise<void>((resolve) => {
    announce = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  holds.set(sessionId, [...(holds.get(sessionId) ?? []), { gate, announce }]);
  return { entered, release: open };
}

async function bootState() {
  vi.resetModules();
  holds = new Map();
  const api = {
    ready: async () => ({ ok: true }),
    sessions: async () => ({ sessions: [STORY_A, STORY_B], lineage: {} as LineageMap }),
    messages: async (_backend: BackendId, sessionId: string) => {
      const next = holds.get(sessionId)?.shift();
      if (next) {
        next.announce();
        await next.gate;
      }
      return rowsFor(sessionId);
    },
    models: async () => [],
    messageAttachments: async () => [],
    createSession: async () => STORY_A,
    fork: async () => STORY_A,
    deleteSession: async () => [],
    deleteMessage: async () => {},
    prompt: async () => {},
    abort: async () => {},
    respondInteraction: async () => {},
    renameSession: async () => {},
    openSessionTerminal: async () => ({ ok: true }),
    pins: async () => [],
    togglePin: async () => [],
    dirs: async () => [],
    pickDirectory: async () => null,
    trash: async () => [],
    trashAdd: async () => [],
    trashRemove: async () => [],
    archive: async () => ({ sessions: [], directories: [] }),
    archiveAdd: async () => ({ sessions: [], directories: [] }),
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
    capabilities: async () => ({ deleteMessage: true, attachments: true }),
    openPath: async () => ({ ok: true }),
    openExternal: async () => {},
    convertDocument: async () => "",
    checkUpdates: async () => ({
      currentVersion: "0.5.9",
      latest: null,
      updateAvailable: false,
    }),
    skipUpdate: async () => ({ ok: true }),
    openRelease: async () => ({ ok: true }),
    fileChanges: async () => null,
    fileChangeDiff: async () => null,
    onEvent: () => () => {},
    ...createOverviewLedgerMock(),
    ...createOverviewCacheMock(),
    ...createDiagnosticsMock(),
  } as unknown as AweforkApi;
  (globalThis as unknown as { window: { awefork: AweforkApi } }).window = { awefork: api };
  const state = await import("../src/renderer/src/state");
  await state.init();
  return state;
}

/**
 * Two tabs: story-a in the active one, story-b parked. Returns the parked
 * record and the active tab's id, the two handles the tests click.
 */
async function twoTabs() {
  const state = await bootState();
  await state.openCanvasTab("story-a");
  const parked = state.store.canvasTabs.find((t) => t.selectedId === "story-b");
  const activeId = state.store.activeCanvasTabId;
  expect(parked).toBeDefined();
  expect(activeId).toBeTruthy();
  if (!parked || !activeId) throw new Error("harness: two tabs expected");
  return { state, parked, activeId };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("tab activation while a story loads", () => {
  it("control: clicks that settle in turn keep both tabs", async () => {
    const { state, parked, activeId } = await twoTabs();

    await state.activateCanvasTab(parked.id); // click story-b, let it finish
    await state.activateCanvasTab(activeId); // then click story-a

    expect(parked.selectedId).toBe("story-b");
    expect(state.store.selectedId).toBe("story-a");
  });

  it("a tab clicked away from while its story loads keeps its story", async () => {
    const { state, parked, activeId } = await twoTabs();

    const slow = hold("story-b");
    const firstClick = state.activateCanvasTab(parked.id); // story-b is still loading…
    await slow.entered;
    await state.activateCanvasTab(activeId); // …so the user clicks back to story-a
    slow.release();
    await firstClick;

    // story-b never left the listing: its tab still names it.
    expect(parked.selectedId).toBe("story-b");
    expect(parked.rootId).toBe("story-b");
    expect(state.store.selectedId).toBe("story-a");
  });

  it("the tab returned to keeps its reading turn", async () => {
    const { state, parked, activeId } = await twoTabs();
    const active = state.activeCanvasTab.value;
    expect(active).toBeDefined();
    if (!active) return;
    state.selectTurnByMessageId("m1"); // the user was reading this turn
    expect(active.selectedTurnId).toBe("story-a:m1");

    const slowParked = hold("story-b");
    const slowActive = hold("story-a");
    const firstClick = state.activateCanvasTab(parked.id); // click story-b
    await slowParked.entered;
    const secondClick = state.activateCanvasTab(activeId); // back to story-a…
    await slowActive.entered;
    slowParked.release(); // …and story-b's load settles first
    await firstClick;
    slowActive.release();
    await secondClick;
    await state.refreshSessions(); // the next routine refresh

    expect(parked.selectedId).toBe("story-b");
    expect(active.selectedId).toBe("story-a");
    expect(active.selectedTurnId).toBe("story-a:m1");
    expect(state.store.selectedId).toBe("story-a");
  });
});
