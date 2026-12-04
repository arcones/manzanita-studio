import { describe, expect, it } from "vitest";
import { personalizeMessage } from "./personalization.js";

describe("personalizeMessage", () => {
  it("replaces every placeholder with an Instagram mention", () => {
    expect(personalizeMessage("Hola {nombre}, gracias {nombre}", "ana_ruiz")).toBe("Hola @ana_ruiz, gracias @ana_ruiz");
  });

  it("does not duplicate the at sign when it was already typed", () => {
    expect(personalizeMessage("Hola @{nombre}", "ana_ruiz")).toBe("Hola @ana_ruiz");
  });

  it("keeps special replacement characters in usernames literal", () => {
    expect(personalizeMessage("Hola {nombre}", "a$&b")).toBe("Hola @a$&b");
  });

  it("leaves messages without placeholder untouched", () => {
    expect(personalizeMessage("Gracias por interesarte", "ana_ruiz")).toBe("Gracias por interesarte");
  });
});
