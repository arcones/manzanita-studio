import type { Automation } from "./automation.js";

export const NAME_PLACEHOLDER = "{nombre}";

const MENTION_PATTERN = new RegExp(`@?${NAME_PLACEHOLDER.replace(/[{}]/g, "\\$&")}`, "g");

export function personalizeMessage(template: string, username: string): string {
  return template.replace(MENTION_PATTERN, () => username ? `@${username}` : "");
}

export function formatAutomationDm(automation: Pick<Automation, "firstDmText" | "resourceLink">, username: string): string {
  const message = personalizeMessage(automation.firstDmText, username);
  return `${message.trim()}\n\n${automation.resourceLink.trim()}`;
}
