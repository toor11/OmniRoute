/**
 * @file alibaba-free-tier-allowlist.test.ts
 * @description Tests for built-in Alibaba free-tier text model allowlists.
 *
 * @changes
 * - [2026-07-25] [Composer] - Add built-in allowlist regression tests
 * - [2026-12-11] - Load from generated fixture packs instead of the repo's
 *   config/alibaba-free-tier-allowlist.json: that file carries a 30-day
 *   `validUntil` (refreshed by scripts/ops/sync-alibaba-allowlist.mjs) and the
 *   loader — correctly — rejects an expired pack, so asserting on the repo file
 *   made this suite fail from 2026-08-28 onward for a stale date rather than a
 *   code defect. Fixtures also let us pin the expired-pack fallback.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ALIBABA_FREE_TIER_TEXT_CAPABLE_MODELS,
  ALIBABA_NO_FREE_TIER_TEXT_MODELS,
  isAlibabaBuiltinFreeTierTextModel,
  isAlibabaBuiltinNoFreeTierTextModel,
  isAlibabaFreeTierAllowlistPackValid,
  loadAlibabaFreeTierAllowlistPack,
  resetAlibabaFreeTierAllowlistCache,
} from "../../open-sse/services/alibabaFreeTierAllowlist.ts";

function writeFixturePack(pack: Record<string, unknown>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alibaba-allowlist-"));
  const file = path.join(dir, "allowlist.json");
  fs.writeFileSync(file, JSON.stringify(pack));
  return file;
}

function withAllowlistPath<T>(packPath: string, run: () => T): T {
  const previousPath = process.env.ALIBABA_FREE_TIER_ALLOWLIST_PATH;
  process.env.ALIBABA_FREE_TIER_ALLOWLIST_PATH = packPath;
  resetAlibabaFreeTierAllowlistCache();
  try {
    return run();
  } finally {
    if (previousPath) process.env.ALIBABA_FREE_TIER_ALLOWLIST_PATH = previousPath;
    else delete process.env.ALIBABA_FREE_TIER_ALLOWLIST_PATH;
    resetAlibabaFreeTierAllowlistCache();
    fs.rmSync(path.dirname(packPath), { recursive: true, force: true });
  }
}

test("built-in allowlist includes operator free models and excludes paid blocklist", () => {
  assert.ok(ALIBABA_FREE_TIER_TEXT_CAPABLE_MODELS.includes("qwen3.6-plus"));
  assert.ok(ALIBABA_FREE_TIER_TEXT_CAPABLE_MODELS.includes("glm-5.2"));
  assert.ok(ALIBABA_NO_FREE_TIER_TEXT_MODELS.includes("qwen3.7-max"));
  assert.ok(ALIBABA_NO_FREE_TIER_TEXT_MODELS.includes("glm-5.2-fast-preview"));
  assert.equal(isAlibabaBuiltinFreeTierTextModel("qwen3.6-plus"), true);
  assert.equal(isAlibabaBuiltinNoFreeTierTextModel("kimi-k2.7-code"), true);
  assert.equal(isAlibabaBuiltinFreeTierTextModel("qwen3.7-max"), false);
});

test("allowlist JSON pack overrides embedded lists when valid", () => {
  const packPath = writeFixturePack({
    asOf: "2026-01-01",
    validUntil: "2099-01-01",
    capable: ["qwen3.6-plus", "fixture-free-model"],
    noFreeTier: ["qwen3.7-max"],
  });

  withAllowlistPath(packPath, () => {
    const pack = loadAlibabaFreeTierAllowlistPack();
    assert.ok(pack);
    assert.ok(isAlibabaFreeTierAllowlistPackValid(pack!));
    assert.deepEqual(pack!.capable, ["qwen3.6-plus", "fixture-free-model"]);
    assert.deepEqual(pack!.noFreeTier, ["qwen3.7-max"]);
  });
});

test("expired allowlist JSON pack falls back to the embedded lists", () => {
  const packPath = writeFixturePack({
    asOf: "2020-01-01",
    validUntil: "2020-01-31",
    capable: ["stale-model"],
    noFreeTier: [],
  });

  withAllowlistPath(packPath, () => {
    assert.equal(loadAlibabaFreeTierAllowlistPack(), null);
    assert.equal(isAlibabaBuiltinFreeTierTextModel("qwen3.6-plus"), true);
    assert.equal(isAlibabaBuiltinFreeTierTextModel("stale-model"), false);
  });
});
