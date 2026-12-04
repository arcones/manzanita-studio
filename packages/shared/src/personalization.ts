export const NAME_PLACEHOLDER = "{nombre}";

const MENTION_PATTERN = new RegExp(`@?${NAME_PLACEHOLDER.replace(/[{}]/g, "\\$&")}`, "g");

export function personalizeMessage(template: string, username: string): string {
  return template.replace(MENTION_PATTERN, () => `@${username}`);
}
