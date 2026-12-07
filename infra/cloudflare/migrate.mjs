import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyDatabaseTarget } from "./verify-database-target.mjs";

function requiredEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const accountId = requiredEnvironment("CLOUDFLARE_ACCOUNT_ID");
const databaseId = requiredEnvironment("CLOUDFLARE_D1_DATABASE_ID");
const databaseName = process.env.CLOUDFLARE_D1_DATABASE_NAME?.trim() || "manzanita-studio";
const token = requiredEnvironment("CLOUDFLARE_D1_API_TOKEN");
const environment = {
  ...process.env,
  CLOUDFLARE_API_TOKEN: token,
};

function run(command, args) {
  const result = spawnSync(command, args, {
    env: environment,
    encoding: "utf8",
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`);
}

const migrationsDirectory = fileURLToPath(new URL("../../apps/api/migrations/", import.meta.url));
const temporaryDirectory = mkdtempSync(join(tmpdir(), "manzanita-d1-"));

function applyMigrations() {
  const wranglerConfigPath = join(temporaryDirectory, "wrangler.json");
  writeFileSync(wranglerConfigPath, JSON.stringify({
    name: "manzanita-studio-migrations",
    account_id: accountId,
    d1_databases: [{
      binding: "DB",
      database_id: databaseId,
      database_name: databaseName,
      migrations_dir: relative(temporaryDirectory, migrationsDirectory),
    }],
  }));
  run("npm", ["exec", "--yes", "--package=wrangler@4.171.0", "--", "wrangler", "--config", wranglerConfigPath,
    "d1", "migrations", "apply", "DB", "--remote", "--force"]);
}

try {
  await verifyDatabaseTarget({ accountId, databaseId, databaseName, token });
  applyMigrations();
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
