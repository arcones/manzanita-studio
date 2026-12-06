import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  TF_VAR_account_id: accountId,
  TF_VAR_database_id: databaseId,
  TF_VAR_database_name: databaseName,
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

function importDatabase() {
  const planPath = join(temporaryDirectory, "import.tfplan");
  const terraform = (args, capture) => run("terraform", [`-chdir=${terraformDirectory}`, ...args], capture);
  terraform(["init"]);
  terraform(["plan", `-out=${planPath}`]);
  const plan = JSON.parse(terraform(["show", "-json", planPath], true));
  if (plan.resource_changes?.some(({ change }) => change.actions.some((action) => action !== "no-op"))) {
    throw new Error("The Terraform plan changes infrastructure. Match the configuration to the existing D1 database before migrating.");
  }
  const database = plan.planned_values?.root_module?.resources?.find(
    ({ address }) => address === "cloudflare_d1_database.manzanita_studio",
  );
  if (database?.values?.id !== databaseId || database.values?.account_id !== accountId) {
    throw new Error("The Terraform plan does not reference the requested D1 database.");
  }
  terraform(["apply", planPath]);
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
  const phase = process.argv[2];
  if (phase !== undefined && phase !== "import" && phase !== "apply") {
    throw new Error("Expected migration phase: import or apply.");
  }
  if (phase !== "apply") importDatabase();
  if (phase !== "import") applyMigrations();
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
