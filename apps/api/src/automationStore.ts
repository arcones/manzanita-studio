import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createDefaultAutomation, type Automation } from "@manzanita/shared";

export class AutomationStore {
  private readonly automationsByMediaId: Map<string, Automation>;

  constructor(private readonly filePath?: string) {
    this.automationsByMediaId = new Map(Object.entries(this.readFromDisk()));
  }

  getOrDefault(mediaId: string): Automation {
    return this.automationsByMediaId.get(mediaId) ?? createDefaultAutomation(mediaId);
  }

  save(automation: Automation): Automation {
    this.automationsByMediaId.set(automation.mediaId, automation);
    this.writeToDisk();
    return automation;
  }

  private readFromDisk(): Record<string, Automation> {
    if (!this.filePath || !existsSync(this.filePath)) return {};
    return JSON.parse(readFileSync(this.filePath, "utf8"));
  }

  private writeToDisk(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(Object.fromEntries(this.automationsByMediaId), null, 2));
  }
}
