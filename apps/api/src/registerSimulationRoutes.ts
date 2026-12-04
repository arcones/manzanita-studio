import type { FastifyInstance } from "fastify";
import { isPrivateReplyWindowOpen, personalizeMessage, type ManualReply } from "@manzanita/shared";
import { SAMPLE_POSTS } from "./localSamplePosts.js";
import type { SimulatedActivityStore } from "./simulatedActivityStore.js";

interface CommentParams {
  mediaId: string;
  commentId: string;
}

interface ManualReplyBody {
  channel?: ManualReply["channel"];
  message?: string;
}

const DM_WINDOW_CLOSED_MESSAGE = "Han pasado más de 7 días desde el comentario: Instagram ya no permite enviar un DM, solo respuesta pública.";

export function registerSimulationRoutes(server: FastifyInstance, simulatedActivityStore: SimulatedActivityStore): void {
  function findComment({ mediaId, commentId }: CommentParams) {
    const post = SAMPLE_POSTS.find((candidate) => candidate.mediaId === mediaId);
    const comment = post?.comments.find((candidate) => candidate.id === commentId);
    return post && comment ? { post, comment } : undefined;
  }

  server.post<{ Params: CommentParams }>("/api/posts/:mediaId/comments/:commentId/simulate-automation", async (request, reply) => {
    const found = findComment(request.params);
    if (!found) return reply.code(404).send();
    const alreadyDelivered = { ...found.post.deliveries[found.comment.id], ...simulatedActivityStore.get(found.comment.id) };
    if (alreadyDelivered.firstDmSentAt) return reply.code(409).send({ message: "Este comentario ya tiene el primer DM." });

    const now = new Date();
    const hasPublicReply = Boolean(alreadyDelivered.publicReplySentAt);
    const canSendDm = isPrivateReplyWindowOpen(found.comment.timestamp, now);
    return simulatedActivityStore.update(found.comment.id, {
      firstDmSentAt: canSendDm ? now.toISOString() : undefined,
      publicReplySentAt: hasPublicReply ? alreadyDelivered.publicReplySentAt : now.toISOString(),
    });
  });

  server.post<{ Params: CommentParams; Body: ManualReplyBody }>(
    "/api/posts/:mediaId/comments/:commentId/simulate-manual-reply",
    async (request, reply) => {
      const found = findComment(request.params);
      if (!found) return reply.code(404).send();
      const { channel, message } = request.body ?? {};
      if ((channel !== "dm" && channel !== "public") || typeof message !== "string" || message.trim().length === 0) {
        return reply.code(400).send({ message: "Indica el canal y escribe el mensaje." });
      }
      const now = new Date();
      if (channel === "dm" && !isPrivateReplyWindowOpen(found.comment.timestamp, now)) {
        return reply.code(409).send({ message: DM_WINDOW_CLOSED_MESSAGE });
      }
      const previousReplies = simulatedActivityStore.get(found.comment.id).manualReplies ?? [];
      const manualReply: ManualReply = {
        channel,
        message: personalizeMessage(message.trim(), found.comment.username),
        sentAt: now.toISOString(),
      };
      return simulatedActivityStore.update(found.comment.id, { manualReplies: [...previousReplies, manualReply] });
    },
  );

}
