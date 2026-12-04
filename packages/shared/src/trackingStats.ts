import { isPrivateReplyWindowOpen, type CommentDelivery } from "./commentDelivery.js";
import type { CommentPreview } from "./commentPreview.js";

export interface TrackingStats {
  totalComments: number;
  matchingComments: number;
  notMatchingComments: number;
  answered: number;
  pending: number;
  pendingWithClosedDmWindow: number;
  publicReplies: number;
  buttonTaps: number;
  resourcesDelivered: number;
  remindersSent: number;
  buttonTapRatePercent: number;
}

export function computeTrackingStats(
  previews: CommentPreview[],
  deliveries: Record<string, CommentDelivery>,
  now: Date,
): TrackingStats {
  const deliveryOf = (preview: CommentPreview): CommentDelivery => deliveries[preview.comment.id] ?? {};
  const matching = previews.filter((preview) => preview.matches);
  const pending = matching.filter((preview) => !deliveryOf(preview).firstDmSentAt);
  const answered = previews.filter((preview) => deliveryOf(preview).firstDmSentAt).length;
  const buttonTaps = previews.filter((preview) => deliveryOf(preview).buttonTappedAt).length;

  return {
    totalComments: previews.length,
    matchingComments: matching.length,
    notMatchingComments: previews.length - matching.length,
    answered,
    pending: pending.length,
    pendingWithClosedDmWindow: pending.filter((preview) => !isPrivateReplyWindowOpen(preview.comment.timestamp, now)).length,
    publicReplies: previews.filter((preview) => deliveryOf(preview).publicReplySentAt).length,
    buttonTaps,
    resourcesDelivered: previews.filter((preview) => deliveryOf(preview).resourceSentAt).length,
    remindersSent: previews.filter((preview) => deliveryOf(preview).reminderSentAt).length,
    buttonTapRatePercent: answered === 0 ? 0 : Math.round((buttonTaps / answered) * 100),
  };
}
