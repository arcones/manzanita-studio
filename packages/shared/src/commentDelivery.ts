export const PRIVATE_REPLY_WINDOW_DAYS = 7;

export interface ManualReply {
  channel: "dm" | "public";
  message: string;
  sentAt: string;
}

export interface CommentDelivery {
  firstDmSentAt?: string;
  publicReplySentAt?: string;
  buttonTappedAt?: string;
  resourceSentAt?: string;
  reminderSentAt?: string;
  manualReplies?: ManualReply[];
  simulated?: boolean;
}

export interface PostStats {
  reach: number;
  likes: number;
  saves: number;
  shares: number;
}

export function parseInstagramTimestamp(rawTimestamp: string): Date {
  return new Date(rawTimestamp.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
}

export function isPrivateReplyWindowOpen(commentTimestamp: string, now: Date): boolean {
  const commentAgeInMilliseconds = now.getTime() - parseInstagramTimestamp(commentTimestamp).getTime();
  return commentAgeInMilliseconds <= PRIVATE_REPLY_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}
