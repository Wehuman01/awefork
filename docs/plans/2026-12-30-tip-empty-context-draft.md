# Tip Empty-Context Draft Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let a draft opened from a session tip opt into a ✂ empty-context fork, while keeping the default “continue this session” behavior unchanged.

**Architecture:** Reuse the existing `ForkContextMode = "none"` backend path. The only behavioral change is that `sendDraft` must treat `contextMode === "none"` as a fork even when `atMessageId` is null; adapters already create a fresh session in the parent directory and record lineage for that case. The canvas toggle becomes available on tip drafts, and its label/placeholder/position follow whether the draft will fork.

**Tech Stack:** Electron, Vue 3, TypeScript, Vitest, electron-vite/electron-builder.

---

### Task 1: Lock the send behavior with a failing test

**Files:**
- Modify: `tests/renderer-file-drafts.test.ts`

**Step 1: Write the failing test**

Add a distinct forked-session fixture and a test under `describe("sending")`:

```ts
it("forks an empty-context session when a tip draft opts out of history", async () => {
  const h = await bootState();
  h.state.openDraft(TIP);
  h.state.setDraftText("从空白开始");
  h.state.setDraftContextMode("none");

  await h.state.sendDraft();

  expect(h.api.fork).toHaveBeenCalledWith("opencode", "s1", null, { context: "none" });
  expect(h.api.prompt).toHaveBeenCalledWith("opencode", "s1-empty", "从空白开始", null, []);
});
```

Also keep a regression assertion that a normal tip draft still continues the original session without calling `fork`.

**Step 2: Run the test and watch it fail**

```bash
npx vitest run tests/renderer-file-drafts.test.ts
```

Expected: the new test fails because `sendDraft` currently calls `prompt` on `s1` and never calls `fork`.

### Task 2: Route empty-context tip drafts through the existing fork path

**Files:**
- Modify: `src/renderer/src/state.ts:6254`

**Step 1: Minimal implementation**

```ts
if (sentDraft.atMessageId || sentDraft.contextMode === "none") {
```

The existing branch already asks about tags, calls `fork(..., { context: "none" })`, refreshes sessions, lands in the fork, and sends the prompt there.

**Step 2: Verify green**

```bash
npx vitest run tests/renderer-file-drafts.test.ts tests/renderer-fork-tags.test.ts
```

### Task 3: Expose and correctly label the tip-draft toggle

**Files:**
- Modify: `src/renderer/src/components/session-canvas.vue`

**Step 1: Add a single derived predicate**

```ts
const draftForks = computed(
  () => store.draft?.atMessageId != null || store.draft?.contextMode === "none",
);
```

**Step 2: Use it consistently**

- Remove `v-if="store.draft?.atMessageId != null"` from the `.draft-ctx` toggle.
- Header: `draftForks ? t("canvas.newBranch") : t("canvas.continueBranch")`.
- Placeholder: `draftForks ? t("canvas.phNew") : t("canvas.phContinue")`.
- Draft cell: pass a non-null anchor when the draft forks, so a tip ✂ draft floats in the row below the tip where `resolveForkSource` will place the new branch:

```ts
return draftCellFor(
  anchor,
  draftForks ? (store.draft.atMessageId ?? anchor.messageId) : null,
  graph.value.nodes,
);
```

**Step 3: Verify the component still typechecks**

```bash
npm run typecheck
```

### Task 4: Full verification and packaging

**Step 1: Run the shared gate**

```bash
npm run verify
```

**Step 2: Build the distributable**

```bash
npm run dist
```

**Step 3: Replace the installed app after a successful build**

Back up `/Applications/awefork.app` to the approved temp directory, copy the new `dist/mac-arm64/awefork.app` into `/Applications`, and verify the installed `app.asar` hash matches the newly built bundle. The running app may keep the old process until the user restarts it.
