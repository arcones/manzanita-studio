import { createHash } from "node:crypto";
import { choosePublicReply, formatAutomationDm, isPrivateReplyWindowOpen, matchesKeyword, parseInstagramTimestamp, type Automation } from "@manzanita/shared";
import type { InstagramAutomationStore } from "./instagramAutomationStore.js";
import { InstagramCredentialUnavailable, InstagramRequestRejected, type createInstagramGraph, type GraphPage } from "./instagramGraph.js";
import { createInstagramPrivateReplySender } from "./instagramPrivateReply.js";
import { hasResourceInInstagramHistory, normalizeResourceLink } from "./instagramResourceHistory.js";

const SCAN_INTERVAL_MS = 60_000;

interface InstagramComment {
  id: string;
  text?: string;
  timestamp?: string;
  from?: { username?: string; id?: string };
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
  const candidates: { automation: Automation; comment: InstagramComment; timestamp: number; dmSent: boolean }[] = [];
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
        if (!Number.isFinite(timestamp) || timestamp > now.getTime() ||
            !matchesKeyword(comment.text, { keyword: automation.keyword })) return [];
        if (!automation.publicRepliesEnabled && !isPrivateReplyWindowOpen(comment.timestamp, now)) return [];
        return [{ automation, comment, timestamp }];
      });
      const commentIds = eligible.map(({ comment }) => comment.id);
      const sent = await store.readPrivateReplies(accountId, commentIds);
      const publicReplies = automation.publicRepliesEnabled ? await store.readPublicReplies(accountId, commentIds) : {};
      for (const candidate of eligible) {
        const status = sent[candidate.comment.id];
        if (status === "sent" && automation.publicRepliesEnabled && !publicReplies[candidate.comment.id]) {
          candidates.push({ ...candidate, dmSent: true });
        } else if (!status && isPrivateReplyWindowOpen(candidate.comment.timestamp ?? "", now)) {
          candidates.push({ ...candidate, dmSent: false });
        }
      }
      cursor = page.paging?.next ? page.paging.cursors?.after : undefined;
      if (!cursor || seenCursors.has(cursor)) break;
      seenCursors.add(cursor);
    }
  }

  const send = createInstagramPrivateReplySender(accountId, graph, store);
  candidates.sort((first, second) => first.timestamp - second.timestamp);
  for (const { automation, comment, dmSent } of candidates) {
    if (shouldStop()) return;
    const username = comment.from?.username ?? "";
    if (!dmSent) {
      if (!isPrivateReplyWindowOpen(comment.timestamp ?? "", new Date())) continue;
      const recipientId = comment.from?.id;
      const resource = normalizeResourceLink(automation.resourceLink);
      if (!recipientId || !/^\d+$/.test(recipientId) || !resource) continue;
      const message = formatAutomationDm(automation, username);
      if (Buffer.byteLength(message) > 1000) continue;
      const deliveryKey = createHash("sha256").update(JSON.stringify([accountId, recipientId, resource])).digest("hex");
      if (await store.hasResourceDelivery(deliveryKey)) continue;
      let existingResource: boolean;
      try {
        existingResource = await hasResourceInInstagramHistory(graph, accountId, recipientId, resource);
      } catch {
        console.error("Instagram resource history check failed");
        continue;
      }
      if (existingResource) {
        await store.markResourceDelivered(deliveryKey);
        continue;
      }
      if (shouldStop()) return;
      if (!isPrivateReplyWindowOpen(comment.timestamp ?? "", new Date()) || !await store.reserveResourceDelivery(deliveryKey)) continue;
      const status = await send(comment.id, message, automation);
      if (status === "sent") await store.markResourceDelivered(deliveryKey);
      if (status === "skipped" || status === "rejected") await store.releaseResourceDelivery(deliveryKey);
      if (status === "rejected") {
        console.error("Instagram rejected an automated private reply");
        return;
      }
      if (status !== "sent") continue;
    }

    if (!automation.publicRepliesEnabled || shouldStop()) continue;
    const message = choosePublicReply(comment.id, username, automation.publicReplyVariants)?.trim();
    if (!message || !await store.reservePublicReply(accountId, comment.id, automation)) continue;
    try {
      const result = await graph<{ id?: string }>(`${comment.id}/replies`, {}, { message });
      if (result.id) await store.finishPublicReply(accountId, comment.id, true);
    } catch (error) {
      if (error instanceof InstagramRequestRejected || error instanceof InstagramCredentialUnavailable) {
        await store.finishPublicReply(accountId, comment.id, false);
        console.error("Instagram rejected an automated public reply");
      }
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
