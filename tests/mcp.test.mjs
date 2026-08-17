import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { evaluate, listContracts, verifyReceipt } from "../core/evaluate.mjs";
import { handleRequest } from "../mcp/server.mjs";

async function scenario(name) {
  return JSON.parse(await readFile(new URL(`../scenarios/${name}.json`, import.meta.url), "utf8"));
}

function call(name, args, id = 1) {
  return handleRequest({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args }
  }).result.structuredContent;
}

test("MCP evaluation, contract, and receipt tools have direct API parity", async () => {
  const input = await scenario("games");
  input.enabledExtensions = ["games"];

  const direct = evaluate(input);
  assert.deepEqual(call("experience_evaluate", { input }), direct);
  assert.deepEqual(call("experience_contracts", {}), listContracts());
  assert.deepEqual(call("experience_verify_receipt", { evaluation: direct }), verifyReceipt(direct));
});

test("MCP advertises only the three public tools", () => {
  const initialized = handleRequest({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(initialized.result.serverInfo.name, "before-the-component");

  const listed = handleRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  assert.deepEqual(listed.result.tools.map((tool) => tool.name), [
    "experience_evaluate",
    "experience_contracts",
    "experience_verify_receipt"
  ]);
});

test("MCP serves newline-delimited JSON-RPC over stdio", async () => {
  const server = spawn(process.execPath, [fileURLToPath(new URL("../mcp/server.mjs", import.meta.url))], {
    stdio: ["pipe", "pipe", "pipe"]
  });
  let stdout = "";
  let stderr = "";
  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stdout.on("data", (chunk) => { stdout += chunk; });
  server.stderr.on("data", (chunk) => { stderr += chunk; });

  server.stdin.end(`${JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/list", params: {} })}\n`);
  const exitCode = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("close", resolve);
  });

  assert.equal(exitCode, 0, stderr);
  const response = JSON.parse(stdout.trim());
  assert.equal(response.id, 7);
  assert.deepEqual(response.result.tools.map((tool) => tool.name), [
    "experience_evaluate",
    "experience_contracts",
    "experience_verify_receipt"
  ]);
});
