import { isPrivateReplyWindowOpen, matchesKeyword, NAME_PLACEHOLDER, parseInstagramTimestamp, personalizeMessage, type Automation } from "@manzanita/shared";
import type { InstagramAutomationStore } from "./instagramAutomationStore.js";
import type { createInstagramGraph, GraphPage } from "./instagramGraph.js";
import { createInstagramPrivateReplySender } from "./instagramPrivateReply.js";

const SCAN_INTERVAL_MS = 60_000;

interface InstagramComment {
  id: string;
  text?: string;
  timestamp?: string;
  from?: { username?: string; id?: string };
}

export function formatAutomationDm(automation: Pick<Automation, "firstDmText" | "resourceLink">, username: string) {
  const message = username ? personalizeMessage(automation.firstDmText, username) :
    automation.firstDmText.replaceAll(`@${NAME_PLACEHOLDER}`, "").replaceAll(NAME_PLACEHOLDER, "");
  return `${message.trim()}\n\n${automation.resourceLink.trim()}`;
}

export async function scanInstagramAutomations(
  accountId: string,
  graph: ReturnType<typeof createInstagramGraph>,
  store: InstagramAutomationStore,
  shouldStop: () => boolean,
) {
  const active = await store.readActiveAutomations(accountId);
  if (!active.length || shouldStop()) return;
  const profile = await graph<{ id?: string; username?: string }>(accountId, { fields: "id,username" });
  if (profile.id !== accountId || !profile.username) return;
  const candidates: { automation: Automation; comment: InstagramComment; timestamp: number }[] = [];
  for (const automation of active) {
    if (shouldStop()) return;
    if (!/^\d+$/.test(automation.mediaId)) continue;
    const owner = await graph<{ owner?: { id?: string } }>(automation.mediaId, { fields: "owner" });
    if (owner.owner?.id !== accountId) continue;
    const now = new Date();
    const seenCursors = new Set<string>();
    let cursor: string | undefined;
    while (!shouldStop()) {
      const page: GraphPage<InstagramComment> = await graph(`${automation.mediaId}/comments`, {
        fields: "id,text,timestamp,from{id,username}", limit: "100", ...(cursor ? { after: cursor } : {}),
      });
      const eligible = page.data.flatMap((comment) => {
        if (!/^\d+$/.test(comment.id) || !comment.timestamp || !comment.text || comment.from?.id === accountId ||
            (profile.username && comment.from?.username?.toLowerCase() === profile.username.toLowerCase())) return [];
        const timestamp = parseInstagramTimestamp(comment.timestamp).getTime();
        if (timestamp > now.getTime() || !isPrivateReplyWindowOpen(comment.timestamp, now) ||
            !matchesKeyword(comment.text, { keyword: automation.keyword })) return [];
        return [{ automation, comment, timestamp }];
      });
      const sent = await store.readPrivateReplies(accountId, eligible.map(({ comment }) => comment.id));
      candidates.push(...eligible.filter(({ comment }) => !sent[comment.id]));
      cursor = page.paging?.next ? page.paging.cursors?.after : undefined;
      if (!cursor || seenCursors.has(cursor)) break;
      seenCursors.add(cursor);
    }
  }

  const send = createInstagramPrivateReplySender(accountId, graph, store);
  candidates.sort((first, second) => first.timestamp - second.timestamp);
  for (const { automation, comment } of candidates) {
    if (shouldStop()) return;
    if (!isPrivateReplyWindowOpen(comment.timestamp ?? "", new Date())) continue;
    const message = formatAutomationDm(automation, comment.from?.username ?? "");
    if (Buffer.byteLength(message) > 1000) continue;
    const status = await send(comment.id, message, automation);
    if (status === "rejected") {
      console.error("Instagram rejected an automated private reply");
      return;
    }
  }
}

export function startInstagramAutomationWorker(
  accountId: string,
  graph: ReturnType<typeof createInstagramGraph>,
  store: InstagramAutomationStore,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let activeScan: Promise<void>;
  function scan() {
    activeScan = scanInstagramAutomations(accountId, graph, store, () => stopped)
      .catch(() => console.error("Instagram automation scan failed"))
      .finally(() => {
        if (!stopped) timer = setTimeout(scan, SCAN_INTERVAL_MS);
      });
  }
  scan();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await activeScan;
  };
}
