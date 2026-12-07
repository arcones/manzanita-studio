const message = { type: "string", maxLength: 2000 };

export const automationBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["keyword", "firstDmText", "firstDmButtonLabel", "resourceDmText", "resourceLink", "publicReplyVariants"],
  properties: {
    enabled: { type: "boolean" },
    confirmed: { type: "boolean" },
    publicRepliesEnabled: { type: "boolean" },
    keyword: { type: "string", maxLength: 160 },
    firstDmText: message,
    firstDmButtonLabel: { type: "string", maxLength: 80 },
    resourceDmText: message,
    resourceLink: { type: "string", maxLength: 2048 },
    publicReplyVariants: { type: "array", maxItems: 30, items: message },
  },
};
