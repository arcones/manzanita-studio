import assert from "node:assert/strict";
import { test } from "vitest";
import { verifyDatabaseTarget } from "./verify-database-target.mjs";

const target = {
  accountId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  databaseId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  databaseName: "fictional-test-db",
  token: "fictional-test-token",
};

test("verifies the database within the intended account before migrations", async () => {
  await verifyDatabaseTarget(target, async (url, options) => {
    assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${target.accountId}/d1/database/${target.databaseId}`);
    assert.equal(options.headers.Authorization, "Bearer fictional-test-token");
    assert.equal(options.redirect, "error");
    return Response.json({ success: true, result: { uuid: target.databaseId, name: target.databaseName } });
  });
});

for (const [label, success, uuid, name] of [
  ["a failed lookup", false, target.databaseId, target.databaseName],
  ["the wrong database ID", true, "wrong-id", target.databaseName],
  ["the wrong database name", true, target.databaseId, "wrong-name"],
]) {
  test(`rejects ${label}`, async () => {
    await assert.rejects(
      verifyDatabaseTarget(target, async () => Response.json({ success, result: { uuid, name } })),
      /did not confirm/,
    );
  });
}

test("fails closed when the account or database is inaccessible", async () => {
  await assert.rejects(
    verifyDatabaseTarget(target, async () => new Response(null, { status: 403 })),
    /HTTP 403/,
  );
});
