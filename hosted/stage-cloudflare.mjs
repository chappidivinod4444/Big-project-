import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "https://agent-office.grass-capacity.workers.dev";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sha256 = /^[0-9a-f]{64}$/;

export function releaseSettings(env, configPath) {
  if (!uuid.test(env.AGENT_OFFICE_D1_ID ?? "")) {
    throw new Error("Set AGENT_OFFICE_D1_ID to the database UUID from the existing DB binding. No version was uploaded.");
  }
  if (!sha256.test(env.AGENT_OFFICE_BASIC_HASH ?? "")) {
    throw new Error("Set AGENT_OFFICE_BASIC_HASH to the hexadecimal SHA-256 digest of a strong app password. No version was uploaded.");
  }
  const fromConfig = (path) => relative(dirname(configPath), join(root, path)).replaceAll("\\", "/");
  return {
    config: {
      name: "agent-office",
      main: fromConfig("dist/cloudflare/worker/index.js"),
      compatibility_date: "2026-11-20",
      workers_dev: true,
      preview_urls: false,
      keep_vars: true,
      assets: {
        directory: fromConfig("dist/cloudflare/client"),
        binding: "ASSETS",
        run_worker_first: true,
      },
      vars: {
        AUTH_MODE: "basic",
        PUBLIC_ORIGIN: origin,
        APP_BASIC_USER: "admin@admin.com",
      },
      d1_databases: [{
        binding: "DB",
        database_id: env.AGENT_OFFICE_D1_ID,
        migrations_dir: fromConfig("hosted/migrations"),
      }],
    },
    secrets: { APP_BASIC_HASH: env.AGENT_OFFICE_BASIC_HASH },
  };
}

export function stageCommand(configPath, secretsPath, dryRun) {
  return [
    join(root, "node_modules/wrangler/bin/wrangler.js"),
    "versions", "upload",
    "--config", configPath,
    "--secrets-file", secretsPath,
    "--message", "Agent Office desks and private sign-in",
    ...(dryRun ? ["--dry-run"] : []),
  ];
}

function main(args) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--dry-run")) {
    throw new Error("Usage: npm run stage:cloudflare -- [--dry-run]");
  }
  const folder = mkdtempSync(join(tmpdir(), "agent-office-stage-"));
  try {
    const config = join(folder, "wrangler.json");
    const secrets = join(folder, "runtime-secrets.json");
    const settings = releaseSettings(process.env, config);
    writeFileSync(config, JSON.stringify(settings.config), { mode: 0o600, flag: "wx" });
    writeFileSync(secrets, JSON.stringify(settings.secrets), { mode: 0o600, flag: "wx" });
    const childEnv = { ...process.env };
    delete childEnv.AGENT_OFFICE_BASIC_HASH;
    const result = spawnSync(process.execPath, stageCommand(config, secrets, args.length === 1), {
      cwd: root,
      env: childEnv,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const redact = (text) => (text ?? "")
      .replaceAll(process.env.AGENT_OFFICE_D1_ID, "[existing database]")
      .replaceAll(settings.secrets.APP_BASIC_HASH, "[hidden]");
    process.stdout.write(redact(result.stdout));
    process.stderr.write(redact(result.stderr));
    if (result.error) throw result.error;
    return result.status ?? 1;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
