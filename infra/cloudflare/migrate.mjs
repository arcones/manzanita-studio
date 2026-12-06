import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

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
  TF_INPUT: "0",
};

function run(command, args, capture = false) {
  const result = spawnSync(command, args, {
    env: environment,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`);
  return result.stdout;
}

const terraformDirectory = fileURLToPath(new URL(".", import.meta.url));
const migrationsDirectory = fileURLToPath(new URL("../../apps/api/migrations/", import.meta.url));
const temporaryDirectory = mkdtempSync(join(tmpdir(), "manzanita-d1-"));

function verifyDatabaseState() {
  const resourceAddress = "cloudflare_d1_database.manzanita_studio";
  const terraform = (args, capture) => run("terraform", [`-chdir=${terraformDirectory}`, ...args], capture);
  terraform(["init"]);
  if (!existsSync(join(terraformDirectory, "terraform.tfstate"))) {
    throw new Error("Missing versioned Terraform state for D1.");
  }
  const state = JSON.parse(terraform(["show", "-json"], true));
  const database = state.values?.root_module?.resources?.find(
    ({ address }) => address === resourceAddress,
  );
  if (database?.values?.id !== databaseId || database.values?.account_id !== accountId) {
    throw new Error("The Terraform state does not reference the requested D1 database.");
  }
  if (database.values.name !== databaseName) {
    throw new Error("CLOUDFLARE_D1_DATABASE_NAME does not match the D1 database in Terraform state.");
  }
}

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
  verifyDatabaseState();
  applyMigrations();
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
