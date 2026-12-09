import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { releaseSettings, stageCommand } from "./stage-cloudflare.mjs";

const id = "aaaaaaaa-2222-4333-8444-1234567890ab";
const hash = "d".repeat(64);
const secretsPath = join(tmpdir(), "config", "secrets.json");
const configPath = join(tmpdir(), "config", "wrangler.json");

test("cannot upload a release without an explicit existing D1 binding and a password digest", () => {
  assert.throws(() => releaseSettings({}, configPath), /existing DB binding/);
  assert.throws(() => releaseSettings({ AGENT_OFFICE_D1_ID: id, AGENT_OFFICE_BASIC_HASH: "not-a-hash" }, configPath), /SHA-256/);
});

test("release config pins the existing Worker, gates all assets, and keeps secrets separate", () => {
  const { config, secrets } = releaseSettings({
    AGENT_OFFICE_D1_ID: id,
    AGENT_OFFICE_BASIC_HASH: hash,
  }, configPath);
  assert.equal(config.name, "agent-office");
  assert.equal(config.vars.PUBLIC_ORIGIN, "https://agent-office.grass-capacity.workers.dev");
  assert.equal(config.vars.AUTH_MODE, "basic");
  assert.equal(config.preview_urls, false);
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.d1_databases[0].binding, "DB");
  assert.equal(config.d1_databases[0].database_id, id);
  assert.equal(JSON.stringify(config).includes(hash), false);
  assert.deepEqual(secrets, { APP_BASIC_HASH: hash });
});

test("a staged build uploads only and supports an offline smoke test", () => {
  const command = stageCommand(configPath, secretsPath, false);
  assert.deepEqual(command.slice(1, 3), ["versions", "upload"]);
  assert.equal(command.includes("deploy"), false);
  assert.equal(command.includes("--dry-run"), false);
  assert.equal(stageCommand(configPath, secretsPath, true).at(-1), "--dry-run");
});
