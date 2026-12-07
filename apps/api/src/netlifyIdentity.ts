export interface NetlifyIdentityConfiguration {
  readUser(accessToken: string): Promise<string | null>;
  legacyConnection?: { identityUserId: string; accountId: string };
}

export function createNetlifyIdentity(siteOrigin: string): NetlifyIdentityConfiguration["readUser"] {
  const origin = new URL(siteOrigin);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("NETLIFY_IDENTITY_ORIGIN must be an HTTPS origin without credentials or a path");
  }
  const userEndpoint = new URL("/.netlify/identity/user", origin);
  return async (accessToken) => {
    const response = await fetch(userEndpoint, {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error("Netlify Identity unavailable");
    const user = await response.json() as { id?: unknown; confirmed_at?: unknown };
    return typeof user.id === "string" && user.id.length > 0 && typeof user.confirmed_at === "string" ? user.id : null;
  };
}
