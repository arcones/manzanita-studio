import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkLinkAccessibility, createLinkChecker } from "./linkChecker.js";

let server: Server;
let baseUrl: string;
const checkLocalLink = createLinkChecker({ allowNonPublicAddresses: true, timeoutMilliseconds: 500 });

beforeAll(async () => {
  server = createServer((request, response) => {
    const routes: Record<string, () => void> = {
      "/ok": () => response.writeHead(200, { "content-type": "application/pdf" }).end("pdf"),
      "/unauthorized": () => response.writeHead(401).end(),
      "/forbidden": () => response.writeHead(403).end(),
      "/missing": () => response.writeHead(404).end(),
      "/gone": () => response.writeHead(410).end(),
      "/broken": () => response.writeHead(500).end(),
      "/redirect-to-ok": () => response.writeHead(302, { location: "/ok" }).end(),
      "/redirect-to-missing": () => response.writeHead(301, { location: "/missing" }).end(),
      "/redirect-to-login": () => response.writeHead(302, { location: "/login?next=/ok" }).end(),
      "/login": () => response.writeHead(200, { "content-type": "text/html" }).end("<title>Entrar</title>"),
      "/loop": () => response.writeHead(302, { location: "/loop" }).end(),
      "/slow": () => undefined,
    };
    (routes[request.url?.split("?")[0] ?? ""] ?? (() => response.writeHead(404).end()))();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe("link checker", () => {
  it("accepts a public file", async () => {
    expect(await checkLocalLink(`${baseUrl}/ok`)).toMatchObject({ accessible: true, status: 200 });
  });

  it("follows redirects to an accessible file", async () => {
    expect((await checkLocalLink(`${baseUrl}/redirect-to-ok`)).accessible).toBe(true);
  });

  it.each([
    ["/unauthorized", 401],
    ["/forbidden", 403],
    ["/missing", 404],
    ["/gone", 410],
    ["/broken", 500],
    ["/redirect-to-missing", 404],
  ])("rejects %s with status %i", async (path, status) => {
    expect(await checkLocalLink(`${baseUrl}${path}`)).toMatchObject({ accessible: false, status });
  });

  it("rejects a redirect to a login screen", async () => {
    const result = await checkLocalLink(`${baseUrl}/redirect-to-login`);
    expect(result.accessible).toBe(false);
    expect(result.message).toContain("inicio de sesión");
  });

  it("gives up on redirect loops", async () => {
    expect((await checkLocalLink(`${baseUrl}/loop`)).message).toContain("redirige demasiadas veces");
  });

  it("gives up on links that never answer", async () => {
    expect((await checkLocalLink(`${baseUrl}/slow`)).message).toContain("tiempo agotado");
  });

  it("rejects malformed links and other protocols", async () => {
    expect((await checkLocalLink("esto no es un enlace")).accessible).toBe(false);
    expect((await checkLocalLink("ftp://example.com/file")).accessible).toBe(false);
  });

  it("refuses non-public addresses by default", async () => {
    const result = await checkLinkAccessibility(`${baseUrl}/ok`);
    expect(result).toMatchObject({ accessible: false, message: "La dirección del enlace no es pública." });
  });

  it("reports domains that do not exist", async () => {
    const result = await createLinkChecker({ timeoutMilliseconds: 3000 })("https://dominio-que-no-existe-manzanita.invalid/file");
    expect(result.accessible).toBe(false);
  });
});
