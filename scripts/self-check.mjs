#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { canonicalJson } from "../core/canonical.mjs";
import { compileContracts } from "../core/compile.mjs";
import { evaluate, repair, verifyReceipt } from "../core/evaluate.mjs";
import { CONTRACT_MANIFEST } from "../generated/contracts.mjs";
import { callTool } from "../mcp/server.mjs";

async function scenario(name) {
  return JSON.parse(await readFile(new URL(`../scenarios/${name}.json`, import.meta.url), "utf8"));
}

const compiled = await compileContracts();
assert.equal(canonicalJson(compiled.manifest), canonicalJson(CONTRACT_MANIFEST), "generated contracts are stale");

const discovery = await scenario("discovery");
const failedDiscovery = evaluate(discovery);
assert.equal(failedDiscovery.status, "FAIL");
assert.equal(repair(discovery, "tv-uppercase").evaluation.status, "PASS");

const destructive = evaluate(await scenario("destructive"));
assert.equal(destructive.status, "REVIEW_REQUIRED");
assert.equal(verifyReceipt(destructive).valid, true);

const games = await scenario("games");
assert.equal(evaluate(games).status, "UNKNOWN");
games.enabledExtensions = ["games"];
const gamesPass = evaluate(games);
assert.equal(gamesPass.status, "PASS");
assert.deepEqual(callTool("experience_evaluate", { input: games }), gamesPass);
assert.deepEqual(callTool("experience_verify_receipt", { evaluation: gamesPass }), { valid: true, errors: [] });

console.log("Self-check passed: compile parity, four statuses, bounded repair, receipts, and MCP parity hold.");

