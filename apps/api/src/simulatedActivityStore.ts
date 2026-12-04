import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { CommentDelivery } from "@manzanita/shared";

export class SimulatedActivityStore {
  private readonly deliveriesByCommentId: Map<string, CommentDelivery>;

  constructor(private readonly filePath?: string) {
    this.deliveriesByCommentId = new Map(Object.entries(this.readFromDisk()));
  }

  get(commentId: string): CommentDelivery {
    return this.deliveriesByCommentId.get(commentId) ?? {};
  }

  update(commentId: string, changes: CommentDelivery): CommentDelivery {
    const updated = { ...this.get(commentId), ...changes, simulated: true };
    this.deliveriesByCommentId.set(commentId, updated);
    this.writeToDisk();
    return updated;
  }

  private readFromDisk(): Record<string, CommentDelivery> {
    if (!this.filePath || !existsSync(this.filePath)) return {};
    return JSON.parse(readFileSync(this.filePath, "utf8"));
  }

  private writeToDisk(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(Object.fromEntries(this.deliveriesByCommentId), null, 2));
  }
}
