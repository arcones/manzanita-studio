import type { Automation, CommentDelivery, PostStats, SampleComment } from "@manzanita/shared";

export interface PostWithAutomation {
  mediaId: string;
  caption: string;
  timestamp: string;
  stats: PostStats;
  comments: SampleComment[];
  deliveries: Record<string, CommentDelivery>;
  automation: Automation;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => undefined);
  return body?.message ?? `${fallback} (HTTP ${response.status})`;
}

export async function fetchPosts(): Promise<PostWithAutomation[]> {
  if (import.meta.env.MODE === "demo") return (await import("./demoApi.js")).fetchPosts();
  const response = await fetch("/api/posts");
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudieron cargar los posts"));
  return response.json();
}

export interface LinkCheckResult {
  accessible: boolean;
  message: string;
}

export async function checkLink(url: string): Promise<LinkCheckResult> {
  if (import.meta.env.MODE === "demo") return (await import("./demoApi.js")).checkLink(url);
  const response = await fetch("/api/check-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo comprobar el enlace"));
  return response.json();
}

export async function saveAutomation(automation: Automation): Promise<Automation> {
  if (import.meta.env.MODE === "demo") return (await import("./demoApi.js")).saveAutomation(automation);
  const response = await fetch(`/api/posts/${automation.mediaId}/automation`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(automation),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo guardar la automatización"));
  return response.json();
}

export async function simulateAutomation(mediaId: string, commentId: string): Promise<CommentDelivery> {
  if (import.meta.env.MODE === "demo") return (await import("./demoApi.js")).simulateAutomation(mediaId, commentId);
  const response = await fetch(`/api/posts/${mediaId}/comments/${commentId}/simulate-automation`, { method: "POST" });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo simular la automatización"));
  return response.json();
}

export async function simulateManualReply(
  mediaId: string,
  commentId: string,
  reply: { channel: "dm" | "public"; message: string },
): Promise<CommentDelivery> {
  if (import.meta.env.MODE === "demo") return (await import("./demoApi.js")).simulateManualReply(mediaId, commentId, reply);
  const response = await fetch(`/api/posts/${mediaId}/comments/${commentId}/simulate-manual-reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reply),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "No se pudo simular la respuesta"));
  return response.json();
}
