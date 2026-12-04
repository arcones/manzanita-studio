import { lookup } from "node:dns/promises";
import { isPublicIpAddress } from "./publicAddress.js";

export interface LinkCheckResult {
  accessible: boolean;
  message: string;
  status?: number;
}

export type LinkChecker = (url: string) => Promise<LinkCheckResult>;

export interface LinkCheckerOptions {
  allowNonPublicAddresses?: boolean;
  timeoutMilliseconds?: number;
}

const MAXIMUM_REDIRECTS = 5;
const MAXIMUM_BYTES_READ_FOR_TITLE = 200_000;
const DEFAULT_TIMEOUT_MILLISECONDS = 10_000;
const BROWSER_LIKE_HEADERS = { "user-agent": "Mozilla/5.0 (compatible; manzanita-chati link check)", "accept-language": "es,en;q=0.8" };
const LOGIN_URL_PATTERN = /accounts\.google\.com|\/(service)?(login|signin|sign-in)\b/i;
const ACCESS_PAGE_TITLE_PATTERN = /sign.?in|inicia(r)? sesi|need access|necesitas acceso|request access|solicitar acceso/i;
const GOOGLE_HOST_PATTERN = /(^|\.)google\.com$/i;

const messageByStatus: Record<number, string> = {
  401: "Requiere iniciar sesión (401): el enlace no es público.",
  403: "Acceso denegado (403): el enlace no es público.",
  404: "No existe (404): revisa que el enlace esté bien copiado.",
  410: "El recurso ya no existe (410).",
  429: "El servidor del enlace limita las peticiones (429): no se ha podido verificar, prueba más tarde.",
};

function failure(message: string, status?: number): LinkCheckResult {
  return { accessible: false, message, status };
}

function messageForStatus(status: number): string {
  return messageByStatus[status] ?? (status >= 500 ? `El servidor del enlace falla (HTTP ${status}).` : `Respuesta inesperada (HTTP ${status}).`);
}

async function resolvesOnlyToPublicAddresses(hostname: string): Promise<boolean> {
  const addresses = await lookup(hostname, { all: true });
  return addresses.length > 0 && addresses.every(({ address }) => isPublicIpAddress(address));
}

async function readHtmlTitle(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let html = "";
  while (html.length < MAXIMUM_BYTES_READ_FOR_TITLE && !/<\/title>/i.test(html)) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? "";
}

async function describeSuccessfulResponse(response: Response, finalUrl: URL): Promise<LinkCheckResult> {
  const isHtml = (response.headers.get("content-type") ?? "").includes("text/html");
  if (isHtml && GOOGLE_HOST_PATTERN.test(finalUrl.hostname)) {
    const title = await readHtmlTitle(response);
    if (ACCESS_PAGE_TITLE_PATTERN.test(title)) {
      return failure("Google pide iniciar sesión o solicitar acceso: comparte el archivo con «Cualquier persona con el enlace».");
    }
  } else {
    await response.body?.cancel();
  }
  return { accessible: true, message: "El enlace es accesible para cualquier persona.", status: response.status };
}

export function createLinkChecker(options: LinkCheckerOptions = {}): LinkChecker {
  const timeoutMilliseconds = options.timeoutMilliseconds ?? DEFAULT_TIMEOUT_MILLISECONDS;

  return async (rawUrl) => {
    let currentUrl: URL;
    try {
      currentUrl = new URL(rawUrl.trim());
    } catch {
      return failure("El enlace no es válido: debe empezar por http:// o https://.");
    }

    try {
      for (let redirectCount = 0; redirectCount <= MAXIMUM_REDIRECTS; redirectCount++) {
        if (currentUrl.protocol !== "http:" && currentUrl.protocol !== "https:") {
          return failure("El enlace no es válido: debe empezar por http:// o https://.");
        }
        if (!options.allowNonPublicAddresses && !(await resolvesOnlyToPublicAddresses(currentUrl.hostname))) {
          return failure("La dirección del enlace no es pública.");
        }
        if (LOGIN_URL_PATTERN.test(currentUrl.href)) {
          return failure("El enlace lleva a una pantalla de inicio de sesión: no es público.");
        }
        const response = await fetch(currentUrl, {
          redirect: "manual",
          headers: BROWSER_LIKE_HEADERS,
          signal: AbortSignal.timeout(timeoutMilliseconds),
        });
        const location = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && location) {
          await response.body?.cancel();
          currentUrl = new URL(location, currentUrl);
          continue;
        }
        if (response.status >= 200 && response.status < 300) return describeSuccessfulResponse(response, currentUrl);
        await response.body?.cancel();
        return failure(messageForStatus(response.status), response.status);
      }
      return failure("El enlace redirige demasiadas veces.");
    } catch (error) {
      const errorName = (error as Error).name;
      if (errorName === "TimeoutError" || errorName === "AbortError") return failure("El enlace no responde (tiempo agotado).");
      if ((error as NodeJS.ErrnoException).code === "ENOTFOUND") return failure("No se encuentra ese dominio: revisa el enlace.");
      return failure("No se ha podido conectar con el enlace.");
    }
  };
}

export const checkLinkAccessibility = createLinkChecker();
