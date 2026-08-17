#!/usr/bin/env node
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, listContracts, verifyReceipt } from "../core/evaluate.mjs";

const TOOLS = [
  {
    name: "experience_evaluate",
    description: "Evaluate a typed situation against the compiled experience contracts and return its deterministic status, response, findings, and receipt.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { input: { type: "object" } },
      required: ["input"]
    }
  },
  {
    name: "experience_contracts",
    description: "Return the compiled base contract, adopted domain extensions, manifest, and informational public design reference.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} }
  },
  {
    name: "experience_verify_receipt",
    description: "Verify that an evaluation receipt still matches its input, response, findings, status, rules, and any bound human decision.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { evaluation: { type: "object" } },
      required: ["evaluation"]
    }
  }
];

function toolResult(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
    structuredContent: value
  };
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export function callTool(name, args = {}) {
  if (name === "experience_evaluate") return evaluate(args.input);
  if (name === "experience_contracts") return listContracts();
  if (name === "experience_verify_receipt") return verifyReceipt(args.evaluation);
  throw new Error(`Unknown tool: ${name}`);
}

export function handleRequest(request) {
  const id = request?.id;
  const method = request?.method;
  if (method === "notifications/initialized" || method?.startsWith("notifications/")) return null;
  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: request.params?.protocolVersion || "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "before-the-component", version: "0.1.0" },
      instructions: "Evaluate the complete typed situation. UNKNOWN and REVIEW_REQUIRED are designed outcomes; do not invent missing authority or treat public observations as executable rules."
    });
  }
  if (method === "ping") return rpcResult(id, {});
  if (method === "tools/list") return rpcResult(id, { tools: TOOLS });
  if (method === "tools/call") {
    try {
      return rpcResult(id, toolResult(callTool(request.params?.name, request.params?.arguments || {})));
    } catch (error) {
      return rpcResult(id, {
        content: [{ type: "text", text: `Tool error: ${error.message}` }],
        isError: true
      });
    }
  }
  return rpcError(id, -32601, `Method not found: ${method || "<missing>"}`);
}

function runStdio() {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      process.stdout.write(`${JSON.stringify(rpcError(null, -32700, "Parse error"))}\n`);
      return;
    }
    const response = handleRequest(request);
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  });
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) runStdio();

