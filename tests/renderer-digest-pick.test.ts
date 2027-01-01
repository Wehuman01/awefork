import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AweforkApi } from "../src/shared/awefork-api";
import type { BackendEventEnvelope, BackendId } from "../src/shared/backend";
import type { DigestGroup } from "../src/shared/digest-types";
import type {
  AgentEvent,
  ChatMessage,
  ModelChoice,
  SessionSummary,
  TagStore,
} from "../src/shared/types";
import { createDiagnosticsMock } from "./helpers/diagnostics-mock";
import { createOverviewCacheMock, createOverviewLedgerMock } from "./helpers/overview-ledger-mock";

/**
 * The canvas digest pick (画布点选 → 事后总结): the ✦ card button's armed
 * selection and the digest it feeds. Against scripted IPC like the flow
 * test — this one drives the picks (armDigestPick / toggleDigestPick)
 * instead of the dialog's tab list, so the state machine and the
 * pick→startDigest hand-off are what get pinned here.
 */

function root(id: string, title: string): SessionSummary {
  return {
    id,
    title,
    directory: "/demo/project",
    parentSessionId: null,
    origin: "root",
    createdAt: 1,
    updatedAt: 1,
  };
}

const ROOT_A = root("sesA", "故事甲");
const ROOT_B = root("sesB", "故事乙");
const ROOT_C = root("sesC", "故事丙");
const ROOT_D = root("sesD", "故事丁");
const ROOT_E = root("sesE", "故事戊");
/** A story with no turns at all: the digest's "nothing to summarize" path. */
const ROOT_F = root("sesF", "故事空");
const ROOTS = [ROOT_A, ROOT_B, ROOT_C, ROOT_D, ROOT_E, ROOT_F];

function row(
  id: string,
  role: "user" | "assistant",
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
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
    createdAt: 2,
    completedAt: role === "assistant" ? 3 : null,
    finish: role === "assistant" ? "stop" : null,
    outputTokens: null,
    error: null,
    ...extra,
  };
}

/** Real state singleton with scripted IPC; the digest sidecar is a spy. */
async function bootState() {
  vi.resetModules();
  let handler: ((event: BackendEventEnvelope) => void) | undefined;
  const histories = new Map<string, ChatMessage[]>();
  const sessions: SessionSummary[] = [
    ...ROOTS,
    ...["left", "right"].map((id) => ({
      ...root(id, id),
      parentSessionId: ROOT_A.id,
      origin: "fork" as const,
    })),
  ];
  const key = (backend: BackendId, id: string) => `${backend}:${id}`;
  // Stories A and B carry two turns each; C–E one; F none.
  histories.set(key("codex", ROOT_A.id), [
    row("a-u1", "user", "甲的第一个问题"),
    row("a-a1", "assistant", "甲的第一个回答"),
    row("a-u2", "user", "甲的第二个问题"),
    row("a-a2", "assistant", "甲的第二个回答"),
  ]);
  histories.set(key("codex", ROOT_B.id), [
    row("b-u1", "user", "乙的第一个问题"),
    row("b-a1", "assistant", "乙的第一个回答"),
    row("b-u2", "user", "乙的第二个问题"),
    row("b-a2", "assistant", "乙的第二个回答"),
  ]);
  for (const session of [ROOT_C, ROOT_D, ROOT_E]) {
    histories.set(key("codex", session.id), [
      row(`${session.id}-u1`, "user", `${session.title}的问题`),
      row(`${session.id}-a1`, "assistant", `${session.title}的回答`),
    ]);
  }
  const heldPrompts: Array<() => void> = [];
  let pendingHold = false;
  const fork = vi.fn(async (backend: BackendId, id: string, _atMessageId: string | null) => {
    const forked: SessionSummary = {
      ...(sessions.find((session) => session.id === id) ?? ROOT_A),
      id: `fork-${sessions.length + 1}`,
      parentSessionId: id,
      origin: "fork",
    };
    sessions.push(forked);
    histories.set(key(backend, forked.id), []);
    return forked;
  });
  const prompt = vi.fn(
    async (backend: BackendId, id: string, text: string, _model: ModelChoice | null) => {
      const history = histories.get(key(backend, id)) ?? [];
      const land = () =>
        histories.set(key(backend, id), [...history, row(`u-${id}`, "user", text)]);
      if (pendingHold) {
        await new Promise<void>((resolve) => {
          heldPrompts.push(() => {
            land();
            resolve();
          });
        });
      } else {
        land();
      }
    },
  );
  const digestsSave = vi.fn(async (group: DigestGroup) => {
    void structuredClone(group);
    return true;
  });
  const api = {
    ready: async () => ({ ok: true }),
    sessions: async () => ({ sessions: [...sessions], lineage: {} }),
    messages: async (backend: BackendId, id: string) =>
      structuredClone(histories.get(key(backend, id)) ?? []),
    models: async () => [
      { providerId: "demo", modelId: "m-one", modelName: "M One", variants: [] },
    ],
    messageAttachments: async () => [],
    createSession: async () => ROOT_A,
    fork,
    prompt,
    deleteSession: async () => [],
    deleteMessage: async () => {},
    abort: async () => {},
    respondInteraction: async () => {},
    renameSession: vi.fn(async () => {}),
    openSessionTerminal: async () => ({ ok: true }),
    tags: async (): Promise<TagStore> => ({ sessions: {}, colors: {}, forkPref: {} }),
    setSessionTags: async (): Promise<TagStore> => ({ sessions: {}, colors: {}, forkPref: {} }),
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
        { id: "opencode", label: "opencode", installed: true, version: null, versionWarning: null },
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
      currentVersion: "0.5.4",
      latest: null,
      updateAvailable: false,
    }),
    skipUpdate: async () => ({ ok: true }),
    openRelease: async () => ({ ok: true }),
    fileChanges: async () => null,
    fileChangeDiff: async () => null,
    onEvent: (listener: (event: BackendEventEnvelope) => void) => {
      handler = listener;
      return () => {};
    },
    digestsList: async () => [],
    digestsSave,
    ...createOverviewLedgerMock(),
    ...createOverviewCacheMock(),
    ...createDiagnosticsMock(),
  } as unknown as AweforkApi;
  (globalThis as unknown as { window: { awefork: AweforkApi } }).window = { awefork: api };
  const state = await import("../src/renderer/src/state");
  // The same fresh settings singleton state.ts sees — a static import would
  // hold the pre-reset module after vi.resetModules().
  const { settings } = await import("../src/renderer/src/settings");
  await state.init();
  return {
    state,
    settings,
    store: state.store,
    fork,
    prompt,
    digestsSave,
    histories,
    key,
    emit: (event: AgentEvent, backend: BackendId = "codex") => handler?.({ backend, event }),
    append(id: string, answer: ChatMessage) {
      const k = key("codex", id);
      histories.set(k, [...(histories.get(k) ?? []), answer]);
    },
    holdPrompts: () => {
      pendingHold = true;
    },
    releasePrompts: () => {
      const held = [...heldPrompts];
      heldPrompts.length = 0;
      pendingHold = false;
      for (const release of held) release();
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe("canvas digest picks", () => {
  it("arms with the clicked card's story and records the clicked turn", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    expect(h.store.digestPicks).toEqual([
      {
        storyRootId: ROOT_A.id,
        sessionId: ROOT_A.id,
        selectedTurnId: `${ROOT_A.id}:a-u1`,
        title: "甲的第一个问题",
      },
    ]);
    // A tip card (no turn) still picks its story; the scope decides what
    // the turn-less pick contributes.
    h.state.armDigestPick(ROOT_B.id, null);
    expect(h.store.digestPicks.map((pick) => pick.sessionId)).toEqual([ROOT_A.id, ROOT_B.id]);
    expect(h.store.digestPicks[1]?.selectedTurnId).toBeNull();
  });

  it("deduplicates by exact turn and renumbers the remaining picks", async () => {
    const h = await bootState();
    h.state.armDigestPick("sesA", "sesA:a-u2");
    h.state.armDigestPick("sesB", "sesB:b-u1");
    h.state.armDigestPick("sesA", "sesA:a-u1");
    h.state.armDigestPick("sesA", "sesA:a-u2");
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([
      "sesA:a-u2",
      "sesB:b-u1",
      "sesA:a-u1",
    ]);
    h.state.toggleDigestPick("sesB", "sesB:b-u1");
    expect(h.state.digestPickOrderOf("sesA", "sesA:a-u2")).toBe(1);
    expect(h.state.digestPickOrderOf("sesA", "sesA:a-u1")).toBe(2);
    expect(h.state.digestPickOrderOf("sesB", "sesB:b-u1")).toBe(0);
  });

  it("selects sibling replies independently and separates the existing branch comparison", async () => {
    const h = await bootState();
    h.state.toggleDigestPick("left", "left:answer");
    h.state.toggleDigestPick("right", "right:answer");
    expect(h.store.digestPicks.map((p) => p.storyRootId)).toEqual(["sesA", "sesA"]);
    h.state.toggleDigestPick("left", "left:answer");
    expect(h.store.digestPicks.map((p) => p.sessionId)).toEqual(["right"]);
    h.state.beginComparePick("left");
    expect(h.store.digestPicking).toBe(false);
    h.state.beginDigestPicks();
    expect(h.store.comparePickFrom).toBeNull();
  });

  it("accepts more than four answers and reports the shared persistence limit", async () => {
    const h = await bootState();
    const limit = h.state.MAX_DIGEST_STORIES;
    expect(limit).toBeGreaterThan(4);
    for (let i = 0; i < limit; i++) {
      h.state.armDigestPick(ROOT_A.id, `sesA:turn-${i}`);
    }
    h.state.armDigestPick(ROOT_E.id, null);
    expect(h.store.digestPicks).toHaveLength(limit);
    expect(h.store.digestPicks.map((pick) => pick.sessionId)).not.toContain(ROOT_E.id);
    expect(h.store.actionError).toContain(String(limit));
  });

  it("keeps multi-select active until explicitly dismissed, even with zero picks", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_A.id, null);
    h.state.armDigestPick(ROOT_B.id, null);
    h.state.toggleDigestPick(ROOT_A.id, null);
    expect(h.store.digestPicks.map((pick) => pick.sessionId)).toEqual([ROOT_B.id]);
    // Toggling an unpicked story back in is the same handler's other half.
    h.state.toggleDigestPick(ROOT_C.id, null);
    expect(h.store.digestPicks.map((pick) => pick.sessionId)).toEqual([ROOT_B.id, ROOT_C.id]);
    h.state.toggleDigestPick(ROOT_B.id, null);
    h.state.toggleDigestPick(ROOT_C.id, null);
    expect(h.store.digestPicks).toEqual([]);
    expect(h.store.digestPicking).toBe(true);
    h.state.cancelDigestPicks();
    expect(h.store.digestPicking).toBe(false);
  });

  it("reports each card's story position, 0 when unpicked", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_A.id, null);
    h.state.armDigestPick(ROOT_B.id, null);
    expect(h.state.digestPickOrderOf(ROOT_A.id)).toBe(1);
    expect(h.state.digestPickOrderOf(ROOT_B.id)).toBe(2);
    expect(h.state.digestPickOrderOf(ROOT_C.id)).toBe(0);
    // A session the window does not know has no position either.
    expect(h.state.digestPickOrderOf("ses-nope")).toBe(0);
  });

  it("offers a default summary model from settings only when the catalog still has it", async () => {
    const h = await bootState();
    h.settings.labs.digestModel = { providerId: "demo", modelId: "m-one" };
    expect(h.state.defaultDigestModel.value?.modelId).toBe("m-one");
    h.settings.labs.digestModel = { providerId: "demo", modelId: "removed-model" };
    expect(h.state.defaultDigestModel.value).toBeNull();
    h.settings.labs.digestModel = null;
    expect(h.state.defaultDigestModel.value).toBeNull();
  });

  it("replaces a marquee selection with exact turns and preserves tip picks", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_A.id, null);
    // Only graph nodes resolve to picks; the scripted IPC loads them on demand.
    const graphIds = h.state.turnGraph.value.nodes
      .filter((node) => node.kind === "turn")
      .map((node) => node.id);
    const first = graphIds[0];
    const second = graphIds[1];
    expect(first && second).toBeTruthy();
    h.state.selectDigestTurns([first as string, second as string]);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([null, first, second]);
    h.state.selectDigestTurns([]);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([null]);
    expect(h.store.digestPicking).toBe(true);
  });

  it("keeps selections from other tabs in place when a marquee appends turns", async () => {
    const h = await bootState();
    await h.state.openCanvasTab(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    await h.state.openCanvasTab(ROOT_B.id);
    h.state.toggleDigestPick(ROOT_B.id, `${ROOT_B.id}:b-u1`);
    await h.state.openCanvasTab(ROOT_A.id);

    // The marquee includes the prior A pick; it keeps its original position,
    // and the first selected source (the digest's host) does not change.
    h.state.selectDigestTurns([`${ROOT_A.id}:a-u1`, `${ROOT_A.id}:a-u2`]);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([
      `${ROOT_A.id}:a-u1`,
      `${ROOT_B.id}:b-u1`,
      `${ROOT_A.id}:a-u2`,
    ]);
  });

  it("keeps the first source when returning to an earlier tab and extending a marquee", async () => {
    const h = await bootState();
    await h.state.openCanvasTab(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    await h.state.openCanvasTab(ROOT_B.id);
    h.state.toggleDigestPick(ROOT_B.id, `${ROOT_B.id}:b-u1`);
    await h.state.openCanvasTab(ROOT_A.id);

    // selectAnswers supplies every canvas turn, including the existing pick.
    h.state.selectDigestTurns(h.state.turnGraph.value.nodes.map((node) => node.id));

    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([
      `${ROOT_A.id}:a-u1`,
      `${ROOT_B.id}:b-u1`,
      `${ROOT_A.id}:a-u2`,
    ]);
    h.holdPrompts();
    void h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "context",
      length: "brief",
      model: null,
    });
    await vi.advanceTimersByTimeAsync(5);
    expect(h.fork.mock.calls.at(-1)?.slice(0, 3)).toEqual(["codex", ROOT_A.id, "a-u1"]);
  });

  it("clears the whole selection on cancel", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_A.id, null);
    h.state.armDigestPick(ROOT_B.id, null);
    h.state.cancelDigestPicks();
    expect(h.store.digestPicks).toEqual([]);
  });

  it("refuses a turn whose prompt is still an unsent optimistic row", async () => {
    const h = await bootState();
    // A prompt just sent shows under a temporary local_* id until the
    // server's own row lands; a pick made on it could not survive the swap.
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:local_1_0`);
    expect(h.store.digestPicks).toEqual([]);
    expect(h.store.digestPicking).toBe(false);
    expect(h.store.actionError).toContain("完成后再选择");
    h.state.selectDigestTurns([`${ROOT_A.id}:local_1_0`, `${ROOT_A.id}:a-u1`]);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([`${ROOT_A.id}:a-u1`]);
  });

  it("refuses a running tip even after the server assigns it a real message id", async () => {
    const h = await bootState();
    h.append(ROOT_A.id, row("a-live", "user", "正在生成的问题"));
    h.append(
      ROOT_A.id,
      row("a-live-reply", "assistant", "只写了一半", { completedAt: null, finish: null }),
    );
    await h.state.selectSession(ROOT_A.id);
    h.emit({ type: "message.started", sessionId: ROOT_A.id, messageId: "a-live-reply" });

    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-live`);
    h.state.selectDigestTurns([`${ROOT_A.id}:a-u1`, `${ROOT_A.id}:a-live`]);

    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([`${ROOT_A.id}:a-u1`]);
    expect(h.store.actionError).toContain("完成后再选择");
  });

  it("refuses a running story tip when no exact completed turn was picked", async () => {
    const h = await bootState();
    h.emit({ type: "message.started", sessionId: ROOT_A.id, messageId: "a-live-reply" });

    h.state.armDigestPick(ROOT_A.id, null);

    expect(h.store.digestPicks).toEqual([]);
    expect(h.store.actionError).toContain("完成后再选择");
  });

  it("refuses a running tip at send time even if it was picked before the run started", async () => {
    const h = await bootState();
    h.append(ROOT_A.id, row("a-live", "user", "正在生成的问题"));
    h.append(
      ROOT_A.id,
      row("a-live-reply", "assistant", "只写了一半", { completedAt: null, finish: null }),
    );
    await h.state.selectSession(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-live`);
    expect(h.store.digestPicks).toHaveLength(1);

    h.emit({ type: "message.started", sessionId: ROOT_A.id, messageId: "a-live-reply" });
    const started = h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "context",
      length: "brief",
      model: null,
    });

    await vi.advanceTimersByTimeAsync(5);
    expect(await started).toBe(false);
    h.emit({ type: "session.idle", sessionId: ROOT_A.id });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(h.fork).not.toHaveBeenCalled();
    expect(h.prompt).not.toHaveBeenCalled();
    expect(h.store.actionError).toContain("完成后再选择");
  });

  it("drops a pick that starts running before it can be copied", async () => {
    const h = await bootState();
    h.append(ROOT_A.id, row("a-live", "user", "正在生成的问题"));
    h.append(
      ROOT_A.id,
      row("a-live-reply", "assistant", "只写了一半", { completedAt: null, finish: null }),
    );
    await h.state.selectSession(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-live`);
    expect(h.store.digestPicks).toHaveLength(1);

    h.emit({ type: "message.started", sessionId: ROOT_A.id, messageId: "a-live-reply" });
    await vi.advanceTimersByTimeAsync(0);

    expect(h.store.digestPicks).toEqual([]);
    expect(h.state.pickedTurns.value).toEqual([]);
    expect(h.store.actionError).toContain("完成后再选择");
  });

  it("refuses a whole-story digest while any session on that story is running", async () => {
    const h = await bootState();
    h.append(ROOT_A.id, row("a-live", "user", "正在生成的问题"));
    h.append(
      ROOT_A.id,
      row("a-live-reply", "assistant", "只写了一半", { completedAt: null, finish: null }),
    );
    await h.state.selectSession(ROOT_A.id);
    h.emit({ type: "message.started", sessionId: ROOT_A.id, messageId: "a-live-reply" });
    h.holdPrompts();
    const done = h.state.startDigest({
      stories: [
        {
          sessionId: ROOT_A.id,
          storyRootId: ROOT_A.id,
          selectedTurnId: `${ROOT_A.id}:a-u1`,
          title: "故事甲",
        },
      ],
      scope: "story",
      length: "brief",
      model: null,
    });

    try {
      await vi.advanceTimersByTimeAsync(5);
      expect(h.fork).not.toHaveBeenCalled();
      expect(h.prompt).not.toHaveBeenCalled();
      expect(h.store.actionError).toContain("完成后再选择");
    } finally {
      if (h.fork.mock.calls.length > 0) {
        h.releasePrompts();
        const id = h.state.digestGroups.at(-1)?.summarySessionId ?? "";
        h.emit({ type: "message.started", sessionId: id, messageId: `ans-${id}` });
        h.append(id, row(`ans-${id}`, "assistant", "done"));
        h.emit({ type: "session.idle", sessionId: id });
        await vi.advanceTimersByTimeAsync(2_000);
        await done;
      }
    }
  });

  it("does not take over the active tab when the digest source tab was closed", async () => {
    const h = await bootState();
    await h.state.openCanvasTab("sesA");
    h.state.toggleDigestPick("sesA", "sesA:a-u2");
    const sourceTab = h.store.activeCanvasTabId;
    expect(sourceTab).toBeTruthy();
    await h.state.openCanvasTab("sesB");
    h.state.toggleDigestPick("sesB", "sesB:b-u2");
    const task = h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "context",
      length: "brief",
      model: null,
    });
    await vi.advanceTimersByTimeAsync(5);
    await h.state.closeCanvasTab(sourceTab as string);
    const activeTab = h.store.activeCanvasTabId;
    const selected = h.store.selectedId;
    const summaryId = h.state.digestGroups[0]?.summarySessionId ?? "";

    h.emit({ type: "message.started", sessionId: summaryId, messageId: `ans-${summaryId}` });
    h.append(summaryId, row(`ans-${summaryId}`, "assistant", "done"));
    h.emit({ type: "session.idle", sessionId: summaryId });
    await vi.advanceTimersByTimeAsync(2_000);
    await task;

    expect(h.store.activeCanvasTabId).toBe(activeTab);
    expect(h.store.selectedId).toBe(selected);
    expect(h.store.infoToast).toContain("总结完成");
  });

  it("keeps picks from other story tabs when a marquee replaces this canvas's", async () => {
    const h = await bootState();
    await h.state.openCanvasTab(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    await h.state.openCanvasTab(ROOT_B.id);
    expect(h.state.turnGraph.value.nodes.map((node) => node.id)).toContain(`${ROOT_B.id}:b-u2`);
    h.state.selectDigestTurns([`${ROOT_B.id}:b-u2`]);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([
      `${ROOT_A.id}:a-u1`,
      `${ROOT_B.id}:b-u2`,
    ]);
    // The turns this canvas shows are still replaced, not added.
    h.state.selectDigestTurns([`${ROOT_B.id}:b-u1`]);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([
      `${ROOT_A.id}:a-u1`,
      `${ROOT_B.id}:b-u1`,
    ]);
  });

  it("stops resolving marquee picks after the shared selection limit", async () => {
    const h = await bootState();
    const count = 200;
    let idReads = 0;
    let guard = false;
    const sessions = Array.from({ length: count }, (_, index) => {
      const id = `perf-${index}`;
      const session = {
        ...root(id, `故事 ${index}`),
        parentSessionId: index === 0 ? null : "perf-0",
        origin: index === 0 ? ("root" as const) : ("fork" as const),
      };
      Object.defineProperty(session, "id", {
        enumerable: true,
        get() {
          idReads += 1;
          if (guard && idReads > 5_000) throw new Error("resolved past the selection limit");
          return id;
        },
      });
      h.histories.set(h.key("codex", id), [
        row(`u-${index}`, "user", `问题 ${index}`, { createdAt: 100 + index }),
        row(`a-${index}`, "assistant", `回答 ${index}`, { createdAt: 101 + index }),
      ]);
      return session;
    });
    window.awefork.sessions = async () => ({ sessions, lineage: {} });
    await h.state.refreshSessions();
    for (let index = 0; index < count; index += 1) {
      await h.state.selectSession(`perf-${index}`);
    }
    await h.state.selectSession("perf-0");
    const ids = h.state.turnGraph.value.nodes
      .filter((node) => node.kind === "turn")
      .map((node) => node.id);
    expect(ids).toHaveLength(count);
    void h.state.visibleSessions.value;
    idReads = 0;
    guard = true;

    h.state.selectDigestTurns(ids);

    expect(h.store.digestPicks).toHaveLength(h.state.MAX_DIGEST_STORIES);
    expect(idReads).toBeLessThanOrEqual(5_000);
  });

  it("reports the selection limit counting the picks kept from other tabs", async () => {
    const h = await bootState();
    const limit = h.state.MAX_DIGEST_STORIES;
    await h.state.openCanvasTab(ROOT_A.id);
    for (let i = 0; i < limit - 1; i++) {
      h.state.armDigestPick(ROOT_A.id, `${ROOT_A.id}:turn-${i}`);
    }
    await h.state.openCanvasTab(ROOT_B.id);
    h.state.selectDigestTurns([`${ROOT_B.id}:b-u1`, `${ROOT_B.id}:b-u2`]);
    expect(h.store.digestPicks).toHaveLength(limit);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toContain(`${ROOT_B.id}:b-u1`);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).not.toContain(
      `${ROOT_B.id}:b-u2`,
    );
    expect(h.store.actionError).toContain(String(limit));
  });

  it("drops the pick of a turn the user deleted", async () => {
    const h = await bootState();
    await h.state.openCanvasTab(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u2`);
    const node = h.state.turnGraph.value.nodes.find((item) => item.id === `${ROOT_A.id}:a-u2`);
    expect(node).toBeTruthy();
    // The scripted delete only reports success; the listing is what decides.
    h.histories.set(h.key("codex", ROOT_A.id), [
      row("a-u1", "user", "甲的第一个问题"),
      row("a-a1", "assistant", "甲的第一个回答"),
    ]);
    h.state.setDigestDialogOpen(true);
    await h.state.deleteTurn(node as never);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([`${ROOT_A.id}:a-u1`]);
    expect(h.store.digestDialogOpen).toBe(false);
  });

  it("keeps the pick when the delete did not remove the turn", async () => {
    const h = await bootState();
    await h.state.openCanvasTab(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u2`);
    const node = h.state.turnGraph.value.nodes.find((item) => item.id === `${ROOT_A.id}:a-u2`);
    await h.state.deleteTurn(node as never);
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual([`${ROOT_A.id}:a-u2`]);
  });

  it("pairs every picked turn with its own pick instead of aligning lists by position", async () => {
    const h = await bootState();
    await h.state.openCanvasTab(ROOT_A.id);
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u2`);
    await h.state.openCanvasTab(ROOT_B.id);
    h.state.toggleDigestPick(ROOT_B.id, `${ROOT_B.id}:b-u1`);
    expect(
      h.state.pickedTurns.value.map(({ pick, turn }) => [pick.selectedTurnId, turn.messageId]),
    ).toEqual([
      [`${ROOT_A.id}:a-u2`, "a-u2"],
      [`${ROOT_B.id}:b-u1`, "b-u1"],
    ]);
  });

  it("refuses a second start while the first is still creating its branch", async () => {
    const h = await bootState();
    h.state.toggleDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    const realFork = h.fork.getMockImplementation();
    expect(realFork).toBeTypeOf("function");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    h.fork.mockImplementationOnce(async (...args) => {
      await gate;
      return realFork?.(...args);
    });
    const request = {
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "turn" as const,
      model: null,
      length: "brief" as const,
    };
    const settle = async (summaryId: string) => {
      h.emit({ type: "message.started", sessionId: summaryId, messageId: `ans-${summaryId}` });
      h.append(summaryId, row(`ans-${summaryId}`, "assistant", "总结完成"));
      h.emit({ type: "session.idle", sessionId: summaryId });
      await vi.advanceTimersByTimeAsync(2_000);
    };
    const first = h.state.startDigest(request);
    await vi.advanceTimersByTimeAsync(5);
    expect(h.fork).toHaveBeenCalledTimes(1);
    expect(await h.state.startDigest(request)).toBe(false);
    expect(h.store.actionError).toContain("稍候");
    expect(h.fork).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(5);
    await settle(h.state.digestGroups.at(-1)?.summarySessionId ?? "");
    expect(await first).toBe(true);
    // The refusal was only for the overlap: the next start cuts its own branch.
    const third = h.state.startDigest(request);
    await vi.advanceTimersByTimeAsync(5);
    expect(h.fork).toHaveBeenCalledTimes(2);
    await settle(h.state.digestGroups.at(-1)?.summarySessionId ?? "");
    expect(await third).toBe(true);
  });

  it("only the canvas switch controls picking and the dialog", async () => {
    const h = await bootState();
    expect(h.settings.labs.parallelModels).toBe(false);
    expect(h.state.digestEnabled.value).toBe(true);
    h.state.armDigestPick(ROOT_A.id, null);
    h.state.armDigestPick(ROOT_B.id, null);
    h.settings.labs.parallelModels = true;
    await vi.advanceTimersByTimeAsync(0);
    h.settings.labs.parallelModels = false;
    await vi.advanceTimersByTimeAsync(0);
    expect(h.store.digestPicks).toHaveLength(2);
    h.state.setDigestDialogOpen(true);
    h.settings.labs.canvasSelection = false;
    await vi.advanceTimersByTimeAsync(0);
    expect(h.store.digestPicks).toEqual([]);
    expect(h.store.digestDialogOpen).toBe(false);
    expect(h.store.digestPicking).toBe(false);
    h.state.armDigestPick(ROOT_A.id, null);
    expect(h.store.digestPicks).toEqual([]);
  });

  it("keeps picks when opening the single-session menu and jumping across story tabs", async () => {
    const h = await bootState();
    await h.state.openCanvasTab("sesA");
    h.state.toggleDigestPick("sesA", "sesA:a-u1");
    h.state.requestSessionMenu("sesB", 15, 22, "sesB:b-u2");
    expect(h.state.takeSessionMenuRequest()?.sessionId).toBe("sesB");
    await h.state.openCanvasTab("sesB");
    h.state.toggleDigestPick("sesB", "sesB:b-u2");
    expect(h.state.pickedTurns.value.map(({ turn }) => turn.reply)).toEqual([
      "甲的第一个回答",
      "乙的第二个回答",
    ]);
    await h.state.openDigestSource({ sessionId: "sesA", turnMessageId: "sesA:a-u1" });
    expect(h.store.selectedTurnId).toBe("sesA:a-u1");
    expect(h.store.digestPicks).toHaveLength(2);
    await h.state.switchBackend("opencode");
    expect(h.store.digestPicks).toHaveLength(0);
  });

  it("refreshes a digest source before jumping and drops a deleted pick", async () => {
    const h = await bootState();
    await h.state.openCanvasTab("sesA");
    h.state.toggleDigestPick("sesA", "sesA:a-u2");
    await h.state.openCanvasTab("sesB");
    h.state.toggleDigestPick("sesB", "sesB:b-u2");
    h.histories.set(
      h.key("codex", "sesA"),
      h.histories.get(h.key("codex", "sesA"))?.slice(0, 2) ?? [],
    );

    await h.state.openDigestSource({ sessionId: "sesA", turnMessageId: "sesA:a-u2" });

    expect(h.store.selectedTurnId).not.toBe("sesA:a-u2");
    expect(h.store.digestPicks.map((pick) => pick.selectedTurnId)).toEqual(["sesB:b-u2"]);
    expect(h.store.actionError).toContain("找不到原始回合");
  });

  it("refreshes digest material so a source deleted in another window is not sent", async () => {
    const h = await bootState();
    h.state.toggleDigestPick("sesA", "sesA:a-u2");
    h.histories.set(
      h.key("codex", "sesA"),
      h.histories.get(h.key("codex", "sesA"))?.slice(0, 2) ?? [],
    );

    void h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "context",
      length: "brief",
      model: null,
    });
    await vi.advanceTimersByTimeAsync(5);

    expect(h.fork).not.toHaveBeenCalled();
    expect(h.prompt).not.toHaveBeenCalled();
    expect(h.store.actionError).toContain("找不到可总结的回合");
  });

  it("refuses a disappeared turn instead of sending a different answer", async () => {
    const h = await bootState();
    const ok = await h.state.startDigest({
      stories: ["a-u1", "gone"].map((id) => ({
        sessionId: "sesA",
        storyRootId: "sesA",
        title: "甲",
        selectedTurnId: `sesA:${id}`,
      })),
      scope: "turn",
      length: "brief",
      model: null,
    });
    expect(ok).toBe(false);
    expect(h.fork).not.toHaveBeenCalled();
    expect(h.prompt).not.toHaveBeenCalled();
  });

  it("starts the digest from the picks: fork at the first story's clicked turn", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_A.id, `${ROOT_A.id}:a-u1`);
    h.state.armDigestPick(ROOT_B.id, null);
    h.holdPrompts();
    const done = h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "story",
      model: null,
      length: "brief",
    });
    await vi.advanceTimersByTimeAsync(5);
    h.releasePrompts();
    // The fork is cut at the clicked turn, on the first story — the pick
    // order is the digest order.
    expect(h.fork).toHaveBeenCalledWith("codex", ROOT_A.id, "a-u1", { context: "none" });
    // The selection is consumed: the canvas returns to normal clicking.
    expect(h.store.digestPicks).toEqual([]);
    const group = h.state.digestGroups.at(-1);
    const summaryId = group?.summarySessionId ?? "";
    expect(summaryId).not.toBe("");
    expect(group?.sources.map((source) => source.title)).toEqual(["甲的第一个问题", "故事乙"]);
    h.emit({ type: "message.started", sessionId: summaryId, messageId: `ans-${summaryId}` });
    h.append(summaryId, row(`ans-${summaryId}`, "assistant", "画布点选总结完成"));
    h.emit({ type: "session.idle", sessionId: summaryId });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await done).toBe(true);
    expect(group?.status).toBe("done");
    expect(group?.text).toBe("画布点选总结完成");
    const sent = String(h.prompt.mock.calls.at(-1)?.[2]);
    expect(sent).toContain("【1 · 甲的第一个问题】");
    expect(sent).toContain("【2 · 故事乙】");
  });

  it("refuses a digest whose combined input exceeds the total budget", async () => {
    const h = await bootState();
    h.histories.set(
      h.key("codex", "sesA"),
      Array.from({ length: 12 }, (_, index) => [
        row(`q-${index}`, "user", `问题 ${index}`),
        row(`a-${index}`, "assistant", "答".repeat(20_000)),
      ]).flat(),
    );
    await h.state.selectSession("sesA");
    h.state.selectDigestTurns(h.state.turnGraph.value.nodes.map((node) => node.id));
    h.holdPrompts();
    const done = h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "context",
      length: "brief",
      model: null,
    });

    try {
      await vi.advanceTimersByTimeAsync(5);
      expect(h.fork).not.toHaveBeenCalled();
      expect(h.prompt).not.toHaveBeenCalled();
      expect(h.store.actionError).toContain("输入过长");
    } finally {
      if (h.fork.mock.calls.length > 0) {
        h.releasePrompts();
        const id = h.state.digestGroups.at(-1)?.summarySessionId ?? "";
        h.emit({ type: "message.started", sessionId: id, messageId: `ans-${id}` });
        h.append(id, row(`ans-${id}`, "assistant", "done"));
        h.emit({ type: "session.idle", sessionId: id });
        await vi.advanceTimersByTimeAsync(2_000);
        await done;
      }
    }
  });

  it("fails with the reason when no picked story has turns", async () => {
    const h = await bootState();
    h.state.armDigestPick(ROOT_F.id, null);
    const ok = await h.state.startDigest({
      stories: h.store.digestPicks.map((pick) => ({ ...pick })),
      scope: "story",
      model: null,
      length: "brief",
    });
    expect(ok).toBe(false);
    expect(h.store.actionError).toContain("故事空");
    expect(h.fork).not.toHaveBeenCalled();
    // A refused digest leaves the selection armed — the user can pick more
    // and try again without re-doing the whole selection.
    expect(h.store.digestPicks).toHaveLength(1);
  });
});
