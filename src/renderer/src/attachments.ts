/**
 * Composer-side attachment staging: read pasted/dropped/picked files into
 * draft attachments — images verbatim, text-like files normalized to
 * text/plain, Word/RTF documents converted in the main process — then
 * flatten them into the prompt payload the IPC layer accepts.
 */
import { fileKind } from "../../shared/attachment-kinds";
import type { PromptAttachment } from "../../shared/types";
import { t } from "./i18n";

/** An image/file staged in a composer, not yet sent. */
export interface DraftAttachment {
  /** Local key for list rendering. */
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
}

/** What staging did with a batch: what stuck, and why the rest didn't. */
export interface StageResult {
  staged: DraftAttachment[];
  /** Human-readable notes about skipped, converted or truncated files. */
  notes: string[];
}

/** Word/RTF → plain text, done in the main process. Injectable for tests. */
export type DocumentTextExtractor = (filename: string, bytes: Uint8Array) => Promise<string>;

const extractViaIpc: DocumentTextExtractor = (filename, bytes) =>
  window.awefork.convertDocument(filename, bytes);

/**
 * opencode inlines text/plain data URLs verbatim, so one runaway attachment
 * can eat the model's whole context window; cap each file here.
 */
export const MAX_TEXT_BYTES = 1_000_000;

/**
 * Images ride along verbatim and render as whole base64 blobs in every
 * message row, replay and retry — an oversized screenshot hurts long after
 * the send. Skip single images past this size instead of staging them.
 */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** Cap on the images staged in one batch, so a folder drop can't pile up. */
export const MAX_IMAGE_TOTAL_BYTES = 40 * 1024 * 1024;

let seq = 0;

function nextId(): string {
  return `att_${Date.now()}_${seq++}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  // btoa needs one call per ~32K chars or the argument list overflows.
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function truncateUtf8(text: string, maxBytes: number): string {
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength <= maxBytes) return text;
  // Back off to a code-point boundary so a multi-byte char isn't split.
  let end = maxBytes;
  while (end > 0) {
    const byte = bytes[end];
    if (byte === undefined || (byte & 0xc0) !== 0x80) break;
    end--;
  }
  return `${new TextDecoder().decode(bytes.subarray(0, end))}\n\n[truncated after 1 MB]`;
}

export async function readAttachments(
  files: FileList | File[],
  extractDocumentText: DocumentTextExtractor = extractViaIpc,
): Promise<StageResult> {
  const staged: DraftAttachment[] = [];
  const notes: string[] = [];
  let imageBytes = 0;
  for (const file of [...files]) {
    const kind = fileKind(file);
    if (kind === "unsupported") {
      notes.push(t("attachments.unsupported", { name: file.name || t("attachments.thisFile") }));
      continue;
    }
    if (kind === "image") {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        notes.push(
          t("attachments.imageTooLarge", { name: file.name || t("attachments.imageName") }),
        );
        continue;
      }
      if (imageBytes + bytes.byteLength > MAX_IMAGE_TOTAL_BYTES) {
        notes.push(
          t("attachments.imageBatchTotal", {
            name: file.name || t("attachments.thisImage"),
          }),
        );
        continue;
      }
      imageBytes += bytes.byteLength;
      staged.push({
        id: nextId(),
        name: file.name || t("attachments.imageName"),
        mime: file.type,
        dataUrl: `data:${file.type};base64,${bytesToBase64(bytes)}`,
      });
      continue;
    }
    let text: string;
    if (kind === "document") {
      try {
        text = await extractDocumentText(file.name, new Uint8Array(await file.arrayBuffer()));
      } catch {
        notes.push(t("attachments.extractFailed", { name: file.name }));
        continue;
      }
      if (!text.trim()) {
        notes.push(t("attachments.noText", { name: file.name }));
        continue;
      }
    } else {
      text = await file.text();
    }
    const clipped = truncateUtf8(text, MAX_TEXT_BYTES);
    if (clipped !== text) notes.push(t("attachments.truncated", { name: file.name }));
    staged.push({
      id: nextId(),
      name: file.name || t("attachments.docName"),
      // opencode only inlines text/plain data URLs; other text mimes would
      // ship to the model as opaque media blocks, so normalize here and let
      // the filename carry the real extension.
      mime: "text/plain",
      dataUrl: `data:text/plain;base64,${bytesToBase64(new TextEncoder().encode(clipped))}`,
    });
  }
  return { staged, notes };
}

/**
 * Cancelled staging: readAttachments resolved AFTER its caller's context moved
 * on (session switch, draft close). The result must not be written into the
 * new context — the chips would cross sessions and projects.
 */
export class StaleStage extends Error {}

/**
 * Read files into staged chips, but reject if the staging's target changes
 * before it completes. The composer passes a closure reading its CURRENT
 * backend/session/draft target so late conversions cannot cross contexts.
 */
export async function readAttachmentsBound(
  files: FileList | File[],
  isStale: () => boolean,
  extractDocumentText: DocumentTextExtractor = extractViaIpc,
): Promise<StageResult> {
  const pending = readAttachments(files, extractDocumentText);
  return new Promise<StageResult>((resolve, reject) => {
    const poll = setInterval(() => {
      if (!isStale()) return;
      clearInterval(poll);
      reject(new StaleStage("staging context changed"));
    }, 120);
    pending.then(
      (result) => {
        clearInterval(poll);
        if (isStale()) reject(new StaleStage("staging context changed"));
        else resolve(result);
      },
      (error) => {
        clearInterval(poll);
        reject(error);
      },
    );
  });
}

/** Flatten staged attachments into the IPC prompt payload. */
export function toPromptAttachments(list: DraftAttachment[]): PromptAttachment[] {
  return list.map((a) => ({ mime: a.mime, filename: a.name, dataUrl: a.dataUrl }));
}

/**
 * Wrap an already-sent attachment (pulled back from the backend for a retry)
 * as a draft chip, so it renders and re-flattens like a freshly staged one.
 */
export function draftFromPrompt(attachment: PromptAttachment): DraftAttachment {
  return {
    id: nextId(),
    name: attachment.filename,
    mime: attachment.mime,
    dataUrl: attachment.dataUrl,
  };
}
