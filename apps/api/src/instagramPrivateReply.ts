import type { Automation } from "@manzanita/shared";
import type { InstagramAutomationStore } from "./instagramAutomationStore.js";
import { InstagramCredentialUnavailable, InstagramRequestRejected, type createInstagramGraph } from "./instagramGraph.js";

export function createInstagramPrivateReplySender(
  accountId: string,
  graph: ReturnType<typeof createInstagramGraph>,
  store: InstagramAutomationStore,
) {
  return async (commentId: string, message: string, activeAutomation?: Automation) => {
    if (!await store.reservePrivateReply(accountId, commentId, activeAutomation)) return "skipped";
    try {
      const result = await graph<{ message_id?: string }>(`${accountId}/messages`, {}, {
        recipient: { comment_id: commentId },
        message: { text: message },
      });
      if (!result.message_id) return "unconfirmed";
      await store.markPrivateReplySent(accountId, commentId);
      return "sent";
    } catch (error) {
      if (error instanceof InstagramRequestRejected || error instanceof InstagramCredentialUnavailable) {
        await store.releasePrivateReply(accountId, commentId);
        return "rejected";
      }
      return "unconfirmed";
    }
  };
}
