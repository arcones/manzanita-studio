import { isIPv4, isIPv6 } from "node:net";

function isPublicIpv4(address: string): boolean {
  const [first = 0, second = 0] = address.split(".").map(Number);
  if (first === 0 || first === 10 || first === 127 || first >= 224) return false;
  if (first === 100 && second >= 64 && second <= 127) return false;
  if (first === 169 && second === 254) return false;
  if (first === 172 && second >= 16 && second <= 31) return false;
  if (first === 192 && second === 168) return false;
  return true;
}

export function isPublicIpAddress(address: string): boolean {
  if (isIPv4(address)) return isPublicIpv4(address);
  if (!isIPv6(address)) return false;
  const lowerCased = address.toLowerCase();
  const mappedIpv4 = lowerCased.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedIpv4?.[1]) return isPublicIpv4(mappedIpv4[1]);
  if (lowerCased === "::" || lowerCased === "::1") return false;
  return !/^(fc|fd|fe[89ab])/.test(lowerCased);
}
