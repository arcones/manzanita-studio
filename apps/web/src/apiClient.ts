import type { Automation, CommentDelivery, PostStats, SampleComment } from "@manzanita/shared";
import { isDemoRoute } from "./routes.js";

export interface PostWithAutomation {
  mediaId: string;
  caption: string;
  timestamp: string;
  stats: Partial<PostStats>;
  commentCount?: number;
  comments: SampleComment[];
  deliveries: Record<string, CommentDelivery>;
  automation: Automation;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => undefined);
  return body?.message ?? `${fallback} (HTTP ${response.status})`;
}

interface InstagramPost {
  id: string;
  caption?: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
  automation: Automation;
}

export interface InstagramCommentPreview {
  comments: SampleComment[];
  partial: boolean;
  privateReplies?: Record<string, "sent" | "unconfirmed">;
}

export async function sendInstagramPrivateReply(accountId: string, mediaId: string, commentId: string, message: string) {
  const result = await requestInstagram<{ status: "sent" }>(
    `${instagramPostPath(accountId, mediaId)}/comments/${encodeURIComponent(commentId)}/private-reply`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, confirmed: true }),
    },
  );
  if (!result) throw new Error("La sesión de Manzanita ha caducado. Vuelve a iniciar sesión.");
  return result;
}

export async function requestInstagram<Response>(path: string, options?: RequestInit): Promise<Response | null> {
  const response = await fetch(`/api/meta/${path}`, { ...options, cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo completar la petición a Instagram"));
  return response.json();
}

export async function fetchInstagramPosts(accountId: string, after?: string, signal?: AbortSignal) {
  const query = after ? `?${new URLSearchParams({ after })}` : "";
  const result = await requestInstagram<{ posts: InstagramPost[]; nextCursor?: string }>(
    `accounts/${encodeURIComponent(accountId)}/posts${query}`, { signal },
  );
  if (!result) throw new Error("La sesión de Manzanita ha caducado. Vuelve a iniciar sesión.");
  const posts: PostWithAutomation[] = result.posts.map((post) => ({
    mediaId: post.id,
    caption: post.caption || "Publicación sin texto",
    timestamp: post.timestamp,
    stats: { likes: post.like_count },
    commentCount: post.comments_count,
    automation: post.automation,
    comments: [],
    deliveries: {},
  }));
  return { posts, nextCursor: result.nextCursor === after ? undefined : result.nextCursor };
}

function instagramPostPath(accountId: string, mediaId: string) {
  return `accounts/${encodeURIComponent(accountId)}/posts/${encodeURIComponent(mediaId)}`;
}

export async function fetchInstagramComments(accountId: string, mediaId: string, signal: AbortSignal) {
  const result = await requestInstagram<InstagramCommentPreview>(`${instagramPostPath(accountId, mediaId)}/comments`, { signal });
  if (!result) throw new Error("La sesión de Manzanita ha caducado. Vuelve a iniciar sesión.");
  return result;
}

export async function saveInstagramAutomation(accountId: string, automation: Automation) {
  const result = await requestInstagram<Automation>(`${instagramPostPath(accountId, automation.mediaId)}/automation`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(automation),
  });
  if (!result) throw new Error("La sesión de Manzanita ha caducado. Vuelve a iniciar sesión.");
  return result;
}

export async function fetchPosts(): Promise<PostWithAutomation[]> {
  if (isDemoRoute()) return (await import("./demoApi.js")).fetchPosts();
  const response = await fetch("/api/posts");
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudieron cargar los posts"));
  return response.json();
}

export interface LinkCheckResult {
  accessible: boolean;
  message: string;
}

export async function checkLink(url: string): Promise<LinkCheckResult> {
  if (isDemoRoute()) return (await import("./demoApi.js")).checkLink(url);
  if (location.pathname === "/") {
    const parsed = URL.parse(url);
    const accessible = parsed?.protocol === "https:" || parsed?.protocol === "http:";
    return { accessible, message: accessible ? "Formato válido." : "Introduce una URL HTTP o HTTPS válida." };
  }
  const response = await fetch("/api/check-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo comprobar el enlace"));
  return response.json();
}

export async function saveAutomation(automation: Automation): Promise<Automation> {
  if (isDemoRoute()) return (await import("./demoApi.js")).saveAutomation(automation);
  const response = await fetch(`/api/posts/${automation.mediaId}/automation`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(automation),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo guardar la automatización"));
  return response.json();
}

export async function simulateAutomation(mediaId: string, commentId: string): Promise<CommentDelivery> {
  if (isDemoRoute()) return (await import("./demoApi.js")).simulateAutomation(mediaId, commentId);
  const response = await fetch(`/api/posts/${mediaId}/comments/${commentId}/simulate-automation`, { method: "POST" });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo simular la automatización"));
  return response.json();
}

export async function simulateManualReply(
  mediaId: string,
  commentId: string,
  reply: { channel: "dm" | "public"; message: string },
): Promise<CommentDelivery> {
  if (isDemoRoute()) return (await import("./demoApi.js")).simulateManualReply(mediaId, commentId, reply);
  const response = await fetch(`/api/posts/${mediaId}/comments/${commentId}/simulate-manual-reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reply),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo simular la respuesta"));
  return response.json();
}
