import { createDefaultAutomation, isPrivateReplyWindowOpen, personalizeMessage, type Automation, type CommentDelivery, type ManualReply } from "@manzanita/shared";
import { SAMPLE_POSTS } from "../../api/src/localSamplePosts.js";

const automations = new Map<string, Automation>();
const activity = new Map<string, CommentDelivery>();
const demoKeywords: Record<string, string> = { "sample-recipe-post": "receta", "sample-plan-post": "plan" };
const demoResourceLink = "https://drive.google.com/file/d/1mSgDQXVQj2fFDWRS_QyLKIn1piHt9WCr/view";

export async function fetchPosts() {
  return SAMPLE_POSTS.map((post) => ({
    ...post,
    automation: automations.get(post.mediaId) ?? {
      ...createDefaultAutomation(post.mediaId),
      keyword: demoKeywords[post.mediaId] ?? "",
      resourceLink: demoResourceLink,
    },
    deliveries: Object.fromEntries(post.comments.map(({ id }) => [id, { ...post.deliveries[id], ...activity.get(id) }])),
  }));
}

export async function saveAutomation(automation: Automation) {
  automations.set(automation.mediaId, automation);
  return automation;
}

export async function checkLink(url: string) {
  const parsed = URL.parse(url);
  const accessible = parsed?.protocol === "https:" || parsed?.protocol === "http:";
  return {
    accessible,
    message: accessible ? "Formato válido. La demo no comprueba el acceso al enlace." : "Introduce una URL HTTP o HTTPS válida.",
  };
}

function findComment(mediaId: string, commentId: string) {
  const post = SAMPLE_POSTS.find((candidate) => candidate.mediaId === mediaId);
  const comment = post?.comments.find((candidate) => candidate.id === commentId);
  if (!post || !comment) throw new Error("No se encontró el comentario.");
  return { comment, delivery: { ...post.deliveries[commentId], ...activity.get(commentId) } };
}

export async function simulateAutomation(mediaId: string, commentId: string) {
  const { comment, delivery } = findComment(mediaId, commentId);
  if (delivery.firstDmSentAt) throw new Error("Este comentario ya tiene el primer DM.");
  const now = new Date();
  const updated = {
    ...delivery,
    firstDmSentAt: isPrivateReplyWindowOpen(comment.timestamp, now) ? now.toISOString() : undefined,
    publicReplySentAt: delivery.publicReplySentAt ?? now.toISOString(),
    simulated: true,
  };
  activity.set(commentId, updated);
  return updated;
}

export async function simulateManualReply(mediaId: string, commentId: string, reply: Pick<ManualReply, "channel" | "message">) {
  const { comment, delivery } = findComment(mediaId, commentId);
  const now = new Date();
  if (reply.channel === "dm" && !isPrivateReplyWindowOpen(comment.timestamp, now)) {
    throw new Error("Han pasado más de 7 días desde el comentario. Solo se permite una respuesta pública.");
  }
  const message = reply.message.trim();
  if (!message) throw new Error("Escribe el mensaje.");
  const manualReply = { ...reply, message: personalizeMessage(message, comment.username), sentAt: now.toISOString() };
  const updated = { ...delivery, manualReplies: [...(delivery.manualReplies ?? []), manualReply], simulated: true };
  activity.set(commentId, updated);
  return updated;
}
