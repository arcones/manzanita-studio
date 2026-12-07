export async function verifyDatabaseTarget({ accountId, databaseId, databaseName, token }, request = fetch) {
  const accountPath = encodeURIComponent(accountId);
  const databasePath = encodeURIComponent(databaseId);
  const response = await request(
    `https://api.cloudflare.com/client/v4/accounts/${accountPath}/d1/database/${databasePath}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    },
  );

  if (!response.ok) {
    throw new Error(`Cloudflare could not verify the D1 database (HTTP ${response.status}).`);
  }

  const { success, result } = await response.json();
  if (success !== true || result?.uuid !== databaseId || result?.name !== databaseName) {
    throw new Error("Cloudflare did not confirm the requested D1 database ID and name in the configured account.");
  }
}
