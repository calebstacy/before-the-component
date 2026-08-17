import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJson, hashValue } from "./canonical.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

export const PREDICATES = new Set([
  "record_observation",
  "required_slots",
  "exact_term_case",
  "explicit_object",
  "safe_initial_focus",
  "context_review_gate",
  "state_named",
  "one_recovery_action",
  "live_region"
]);

const AUTHORITY_TYPES = new Set([
  "public_observation",
  "adopted_for_prototype",
  "extension_adoption",
  "human_required"
]);
const TREATMENTS = new Set(["inform", "enforce", "review"]);

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

function fail(message) {
  throw new Error(`Contract compile refused: ${message}`);
}

function validateAuthority(authority, label, { executable = false } = {}) {
  if (!authority || !AUTHORITY_TYPES.has(authority.type)) fail(`${label} has unsupported authority`);
  if (executable && !authority.recordId) fail(`${label} is executable but has no adoption record`);
}

export function validateRule(rule, { extension = false } = {}) {
  const label = `rule ${rule?.id || "<missing-id>"}`;
  for (const key of ["id", "version", "family", "authority", "treatment", "predicate", "scope", "params", "message", "source"]) {
    if (rule?.[key] === undefined) fail(`${label} is missing ${key}`);
  }
  if (!TREATMENTS.has(rule.treatment)) fail(`${label} has unsupported treatment ${rule.treatment}`);
  if (!PREDICATES.has(rule.predicate)) fail(`${label} names unknown predicate ${rule.predicate}`);
  validateAuthority(rule.authority, label, { executable: rule.treatment !== "inform" });

  if (rule.authority.type === "public_observation" && rule.treatment !== "inform") {
    fail(`${label} promotes a public observation into executable law`);
  }
  if (rule.authority.type === "human_required" && rule.treatment !== "review") {
    fail(`${label} uses human_required authority outside a review gate`);
  }
  if (extension && rule.treatment !== "inform" && rule.authority.type !== "extension_adoption") {
    fail(`${label} is executable inside an extension without extension adoption`);
  }
  if (!extension && rule.authority.type === "extension_adoption") {
    fail(`${label} claims extension authority inside the base contract`);
  }
  return true;
}

export function validateBaseContract(base) {
  if (!base?.$id || !base.version) fail("base contract lacks identity or version");
  validateAuthority(base.authority, "base contract", { executable: true });
  if (base.authority.type !== "adopted_for_prototype") fail("base contract must be explicitly adopted for the prototype");
  if (!Array.isArray(base.contextFields) || base.contextFields.length !== 9) fail("base contract must declare the nine typed context fields");
  if (!Array.isArray(base.experienceKinds) || !base.experienceKinds.length) fail("base contract has no experience kinds");
  if (!Array.isArray(base.rules) || !base.rules.length) fail("base contract has no rules");

  const ruleIds = new Set();
  for (const rule of base.rules) {
    validateRule(rule);
    if (ruleIds.has(rule.id)) fail(`duplicate base rule id ${rule.id}`);
    ruleIds.add(rule.id);
  }
  const kindIds = new Set();
  for (const kind of base.experienceKinds) {
    if (!kind.id || !kind.component || !kind.match) fail("base experience kind is incomplete");
    if (kindIds.has(kind.id)) fail(`duplicate base experience kind ${kind.id}`);
    kindIds.add(kind.id);
  }
  return true;
}

export function validateExtension(extension, base) {
  const label = `extension ${extension?.$id || "<missing-id>"}`;
  if (!extension?.$id || !extension.version || !extension.domain) fail(`${label} lacks identity, version, or domain`);
  validateAuthority(extension.authority, label, { executable: true });
  if (extension.authority.type !== "extension_adoption") fail(`${label} lacks scoped extension adoption`);
  if (extension.extends !== base.$id) fail(`${label} targets ${extension.extends}, expected ${base.$id}`);
  if (Array.isArray(extension.overrides) && extension.overrides.length) fail(`${label} attempts to override shared rules`);

  const extensionPoints = new Set(base.extensionPoints || []);
  for (const point of extension.usesExtensionPoints || []) {
    if (!extensionPoints.has(point)) fail(`${label} uses undeclared extension point ${point}`);
  }

  const baseKinds = new Set(base.experienceKinds.map((kind) => kind.id));
  const extensionKinds = new Set();
  for (const kind of extension.experienceKinds || []) {
    if (!kind.id || !kind.component || !kind.match) fail(`${label} contains an incomplete experience kind`);
    if (baseKinds.has(kind.id) || extensionKinds.has(kind.id)) fail(`${label} conflicts on experience kind ${kind.id}`);
    if (kind.match.domain !== extension.domain) fail(`${label} adds kind ${kind.id} outside its domain`);
    extensionKinds.add(kind.id);
  }

  const baseRules = new Set(base.rules.map((rule) => rule.id));
  const extensionRules = new Set();
  for (const rule of extension.rules || []) {
    validateRule(rule, { extension: true });
    if (baseRules.has(rule.id) || extensionRules.has(rule.id)) fail(`${label} conflicts on rule ${rule.id}`);
    if (!rule.scope?.domains?.includes(extension.domain)) fail(`rule ${rule.id} escapes extension domain ${extension.domain}`);
    extensionRules.add(rule.id);
  }
  return true;
}

export async function loadSourceContracts({ root = projectRoot, includeInvalid = false } = {}) {
  const base = await readJson(join(root, "contracts", "base.json"));
  const designReference = await readJson(join(root, "contracts", "design-reference.json"));
  const games = await readJson(join(root, "extensions", "games.json"));
  const extensions = { games };
  if (includeInvalid) extensions.rogue = await readJson(join(root, "extensions", "rogue-override.invalid.json"));
  return { base, designReference, extensions };
}

export async function compileContracts({ root = projectRoot, write = false, includeInvalid = false } = {}) {
  const sources = await loadSourceContracts({ root, includeInvalid });
  validateBaseContract(sources.base);
  for (const extension of Object.values(sources.extensions)) validateExtension(extension, sources.base);
  if (sources.designReference.authority !== "public_observation" || sources.designReference.treatment !== "inform") {
    fail("third-party design reference must remain informational");
  }

  const contracts = {
    base: sources.base,
    designReference: sources.designReference,
    extensions: sources.extensions
  };
  const manifest = {
    manifestVersion: 1,
    base: { id: sources.base.$id, version: sources.base.version, hash: hashValue(sources.base), authority: sources.base.authority.type },
    designReference: { id: sources.designReference.$id, hash: hashValue(sources.designReference), authority: sources.designReference.authority },
    extensions: Object.fromEntries(Object.entries(sources.extensions).map(([key, extension]) => [key, {
      id: extension.$id,
      version: extension.version,
      hash: hashValue(extension),
      authority: extension.authority.type
    }])),
    compiledHash: hashValue(contracts)
  };

  if (write) {
    const generatedDirectory = join(root, "generated");
    await mkdir(generatedDirectory, { recursive: true });
    const moduleText = `// Generated by npm run compile. Edit source contracts, not this file.\nexport const BASE_CONTRACT = ${JSON.stringify(sources.base, null, 2)};\nexport const DESIGN_REFERENCE = ${JSON.stringify(sources.designReference, null, 2)};\nexport const EXTENSIONS = ${JSON.stringify(sources.extensions, null, 2)};\nexport const CONTRACT_MANIFEST = ${JSON.stringify(manifest, null, 2)};\n`;
    await writeFile(join(generatedDirectory, "contracts.mjs"), moduleText, "utf8");
    await writeFile(join(generatedDirectory, "contract-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }

  return { ...contracts, manifest, canonical: canonicalJson(contracts) };
}

export async function compileExtensionObject(extension, { root = projectRoot } = {}) {
  const { base } = await loadSourceContracts({ root });
  validateBaseContract(base);
  validateExtension(extension, base);
  return { extension, hash: hashValue(extension) };
}
