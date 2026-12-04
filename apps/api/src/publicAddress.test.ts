import { describe, expect, it } from "vitest";
import { isPublicIpAddress } from "./publicAddress.js";

describe("isPublicIpAddress", () => {
  it.each(["8.8.8.8", "142.250.184.14", "2a00:1450:4001:81b::200e"])("accepts public %s", (address) => {
    expect(isPublicIpAddress(address)).toBe(true);
  });

  it.each(["127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "not-an-ip"])(
    "rejects non-public %s",
    (address) => {
      expect(isPublicIpAddress(address)).toBe(false);
    },
  );
});
