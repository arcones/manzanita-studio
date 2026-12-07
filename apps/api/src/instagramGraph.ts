export class InstagramCredentialUnavailable extends Error {}
export class InstagramRequestRejected extends Error {}

export interface GraphPage<Item> {
  data: Item[];
  paging?: { next?: string; cursors?: { after?: string } };
}

export function createInstagramGraph(graphVersion: string, accessToken?: string) {
  return async function graph<Result>(path: string, query: Record<string, string>, payload?: object): Promise<Result> {
    if (!accessToken) throw new InstagramCredentialUnavailable();
    const url = new URL(`https://graph.facebook.com/${graphVersion}/${path}`);
    url.search = new URLSearchParams(query).toString();
    const response = await fetch(url, {
      method: payload ? "POST" : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      headers: { Authorization: `Bearer ${accessToken}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { code?: number } } | null;
      if (response.status === 401 || [102, 190].includes(body?.error?.code ?? 0)) throw new InstagramCredentialUnavailable();
      if (payload && [400, 403, 429].includes(response.status) && typeof body?.error?.code === "number") {
        throw new InstagramRequestRejected();
      }
      throw new Error("Instagram request failed");
    }
    return response.json();
  };
}
