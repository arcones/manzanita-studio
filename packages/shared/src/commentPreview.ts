import type { Automation } from "./automation.js";
import { matchesKeyword } from "./keywordMatcher.js";
import { personalizeMessage } from "./personalization.js";

export interface SampleComment {
  id: string;
  username: string;
  text: string;
  timestamp: string;
}

export interface CommentPreview {
  comment: SampleComment;
  matches: boolean;
  publicReply?: string;
  firstDm?: string;
}

function stableIndexFor(identifier: string, optionCount: number): number {
  let hash = 0;
  for (const character of identifier) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return hash % optionCount;
}

export function choosePublicReply(commentId: string, username: string, variants: string[]): string | undefined {
  const usableVariants = variants.filter((variant) => variant.trim().length > 0);
  if (usableVariants.length === 0) return undefined;
  const chosenVariant = usableVariants[stableIndexFor(commentId, usableVariants.length)] ?? "";
  return personalizeMessage(chosenVariant, username);
}

export function previewComments(automation: Automation, comments: SampleComment[]): CommentPreview[] {
  const hasKeyword = automation.keyword.trim().length > 0;
  return comments.map((comment) => {
    const matches = hasKeyword && matchesKeyword(comment.text, { keyword: automation.keyword });
    return {
      comment,
      matches,
      publicReply: matches ? choosePublicReply(comment.id, comment.username, automation.publicReplyVariants) : undefined,
      firstDm: matches ? personalizeMessage(automation.firstDmText, comment.username) : undefined,
    };
  });
}
