import type { createInstagramGraph, GraphPage } from "./instagramGraph.js";

interface Conversation {
  id: string;
  participants?: { data?: { id?: string }[] };
}

interface Message {
  from?: { id?: string };
  message?: string;
  attachments?: unknown;
}

export function normalizeResourceLink(rawUrl: string): string | undefined {
  const url = URL.parse(rawUrl.trim());
  if (!url || !["http:", "https:"].includes(url.protocol)) return;
  for (const name of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$|igsh$)/i.test(name)) url.searchParams.delete(name);
  }
  url.searchParams.sort();
  return url.href;
}

function containsResourceLink(content: unknown, resource: string): boolean {
  if (typeof content === "string") {
    const links = content.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
    return links.some((link) => normalizeResourceLink(link) === resource ||
      normalizeResourceLink(link.replace(/[),.!?\]}]+$/, "")) === resource);
  }
  return Boolean(content && typeof content === "object" &&
    Object.values(content).some((value) => containsResourceLink(value, resource)));
}

async function* readPages<Item>(
  graph: ReturnType<typeof createInstagramGraph>,
  path: string,
  query: Record<string, string>,
) {
  const seen = new Set<string>();
  let after: string | undefined;
  do {
    const page: GraphPage<Item> = await graph(path, { ...query, ...(after ? { after } : {}) });
    if (!Array.isArray(page.data)) throw new Error("Instagram history page is unavailable");
    yield page.data;
    if (!page.paging?.next) return;
    after = page.paging.cursors?.after;
    if (!after || seen.has(after)) throw new Error("Instagram history pagination is incomplete");
    seen.add(after);
  } while (after);
}

export async function hasResourceInInstagramHistory(
  graph: ReturnType<typeof createInstagramGraph>,
  accountId: string,
  recipientId: string,
  resource: string,
) {
  const conversations = readPages<Conversation>(graph, `${accountId}/conversations`, {
    platform: "instagram", user_id: recipientId, fields: "id,participants{id}",
  });
  for await (const page of conversations) {
    for (const conversation of page) {
      const participants = conversation.participants?.data;
      if (!Array.isArray(participants)) throw new Error("Instagram conversation participants are unavailable");
      if (!participants.some(({ id }) => id === recipientId) || !participants.some(({ id }) => id === accountId)) continue;
      const messages = readPages<Message>(graph, `${encodeURIComponent(conversation.id)}/messages`, {
        fields: "from{id},message,attachments", limit: "20",
      });
      for await (const batch of messages) {
        if (batch.some((message) => message.from?.id === accountId &&
            (containsResourceLink(message.message, resource) || containsResourceLink(message.attachments, resource)))) return true;
      }
    }
  }
  return false;
}
