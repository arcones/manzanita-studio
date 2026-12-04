import { describe, expect, it } from "vitest";
import { isPrivateReplyWindowOpen, parseInstagramTimestamp } from "./commentDelivery.js";

const now = new Date("2026-12-01T12:00:00.000Z");

describe("isPrivateReplyWindowOpen", () => {
  it("is open inside seven days and closed after", () => {
    expect(isPrivateReplyWindowOpen("2026-11-25T12:00:00.000Z", now)).toBe(true);
    expect(isPrivateReplyWindowOpen("2026-11-24T11:59:00.000Z", now)).toBe(false);
  });
});

describe("parseInstagramTimestamp", () => {
  it("parses the Instagram offset format without a colon", () => {
    expect(parseInstagramTimestamp("2026-11-30T22:41:00+0000").toISOString()).toBe("2026-11-30T22:41:00.000Z");
  });
});
