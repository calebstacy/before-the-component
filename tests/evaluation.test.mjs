import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { compileContracts } from "../core/compile.mjs";
import { evaluate, recordHumanDecision, repair, verifyReceipt } from "../core/evaluate.mjs";

async function scenario(name) {
  return JSON.parse(await readFile(new URL(`../scenarios/${name}.json`, import.meta.url), "utf8"));
}

function finding(evaluation, ruleId) {
  return evaluation.findings.find((item) => item.ruleId === ruleId);
}

test("discovery fails, accepts only its bounded repair, then passes", async () => {
  const input = await scenario("discovery");
  const failed = evaluate(input);

  assert.equal(failed.status, "FAIL");
  assert.equal(failed.selection.experienceKind, "discovery.collection_row");
  assert.deepEqual(failed.reasonCodes, ["FAIL:tv-uppercase"]);
  assert.deepEqual(finding(failed, "tv-uppercase").repair, {
    repairId: "repair:tv-uppercase",
    bounded: true,
    path: "/draft/rowTitle",
    before: "New tv shows",
    after: "New TV Shows"
  });

  const repaired = repair(input, "finding:tv-uppercase");
  assert.equal(repaired.repair.before, "New tv shows");
  assert.equal(repaired.repair.after, "New TV Shows");
  assert.equal(repaired.input.draft.rowTitle, "New TV Shows");
  assert.equal(repaired.evaluation.status, "PASS");
  assert.equal(repaired.evaluation.response.language.rowTitle, "New TV Shows");
  assert.equal(verifyReceipt(repaired.evaluation).valid, true);
});

test("destructive confirmation passes exact checks but remains a separate human decision", async () => {
  const evaluation = evaluate(await scenario("destructive"));

  assert.equal(evaluation.status, "REVIEW_REQUIRED");
  assert.deepEqual(evaluation.reasonCodes, ["REVIEW_REQUIRED:minor-account-delete-human-review"]);
  assert.equal(evaluation.selection.experienceKind, "decision.destructive_confirmation");
  assert.deepEqual(evaluation.response.language, {
    title: "Remove the Kids profile?",
    body: "This removes the profile, its viewing activity, and its saved titles from this account.",
    safeAction: "Keep profile",
    destructiveAction: "Remove profile"
  });
  assert.equal(evaluation.response.interaction.initialFocus, "safeAction");
  assert.equal(evaluation.response.interaction.escapeAction, "safeAction");
  assert.equal(evaluation.response.accessibility.role, "alertdialog");
  assert.equal(evaluation.response.accessibility.consequenceDescribed, true);
  assert.equal(finding(evaluation, "required-response-slots").outcome, "PASS");
  assert.equal(finding(evaluation, "destructive-object-explicit").outcome, "PASS");
  assert.equal(finding(evaluation, "destructive-safe-focus").outcome, "PASS");
  assert.equal(finding(evaluation, "minor-account-delete-human-review").outcome, "REVIEW_REQUIRED");
  assert.equal(evaluation.humanDecision, null);
  assert.equal(evaluation.release.shippable, false);

  const decided = recordHumanDecision(evaluation, {
    decision: "exception",
    reviewerRole: "account-domain-content-owner",
    rationale: "Reviewed the prototype consequence language for this demonstration.",
    boundResponseHash: evaluation.receipt.responseHash,
    boundRuleSetHash: evaluation.receipt.ruleSetHash,
    coveredReviewRuleIds: ["minor-account-delete-human-review"]
  });

  assert.equal(evaluation.humanDecision, null, "recording must not mutate the system evaluation");
  assert.equal(decided.status, "REVIEW_REQUIRED", "a human decision must not rewrite system status");
  assert.equal(decided.humanDecision.decision, "exception");
  assert.equal(decided.release.shippable, true);
  assert.equal(verifyReceipt(decided).valid, true);
});

test("games recovery is unknown without its extension and passes with it", async () => {
  const input = await scenario("games");
  const unknown = evaluate(input);
  assert.equal(unknown.status, "UNKNOWN");
  assert.deepEqual(unknown.reasonCodes, ["MISSING_EXTENSION:games"]);
  assert.equal(unknown.selection.candidateKind, "recovery.blocking_interruption");
  assert.equal(unknown.response, null);

  const enabled = structuredClone(input);
  enabled.enabledExtensions = ["games"];
  const passed = evaluate(enabled);
  assert.equal(passed.status, "PASS");
  assert.equal(passed.selection.experienceKind, "recovery.blocking_interruption");
  assert.equal(passed.response.language.title, "Controller disconnected");
  assert.equal(passed.response.interaction.recoveryActions.length, 1);
  assert.equal(passed.response.accessibility.liveRegion, "polite");
  assert.equal(passed.receipt.extensions.length, 1);
  assert.equal(passed.receipt.extensions[0].authority, "extension_adoption");
});

test("unsupported locales remain unknown rather than inheriting en-US rules", async () => {
  const input = await scenario("discovery");
  input.situation.locale = "fr-FR";
  const evaluation = evaluate(input);
  assert.equal(evaluation.status, "UNKNOWN");
  assert.ok(evaluation.reasonCodes.includes("UNSUPPORTED_LOCALE:fr-FR"));
  assert.equal(evaluation.response, null);
});

test("a public observation is informational and cannot affect status", async () => {
  const input = await scenario("discovery");
  input.draft.rowTitle = "New TV Shows";
  const evaluation = evaluate(input);
  const observation = finding(evaluation, "public-design-reference");
  assert.equal(observation.authority, "public_observation");
  assert.equal(observation.treatment, "inform");
  assert.equal(observation.outcome, "INFORM");
  assert.equal(evaluation.status, "PASS");
  assert.deepEqual(evaluation.why.informationalRuleIds, ["public-design-reference"]);
});

test("the compiler rejects the rogue extension instead of weakening shared rules", async () => {
  await assert.rejects(
    compileContracts({ includeInvalid: true }),
    /attempts to override shared rules/
  );
});

test("receipts are deterministic, tamper-evident, and reject stale decisions", async () => {
  const input = await scenario("destructive");
  const first = evaluate(input);
  const second = evaluate(structuredClone(input));
  assert.deepEqual(first.receipt, second.receipt);
  assert.equal(first.evaluationId, second.evaluationId);

  const tampered = structuredClone(first);
  tampered.response.language.title = "Remove it?";
  const tamperCheck = verifyReceipt(tampered);
  assert.equal(tamperCheck.valid, false);
  assert.ok(tamperCheck.errors.includes("RESPONSEHASH_MISMATCH"));

  assert.throws(() => recordHumanDecision(first, {
    decision: "exception",
    reviewerRole: "account-domain-content-owner",
    rationale: "This decision was captured against an obsolete response.",
    boundResponseHash: "sha256:stale-response",
    boundRuleSetHash: first.receipt.ruleSetHash,
    coveredReviewRuleIds: ["minor-account-delete-human-review"]
  }), /Human decision is stale/);
});

test("a reviewed exception requires the owner encoded by the review gate", async () => {
  const evaluation = evaluate(await scenario("destructive"));
  assert.deepEqual(finding(evaluation, "minor-account-delete-human-review").requiredReviewerRoles, ["account-domain-content-owner"]);
  assert.throws(() => recordHumanDecision(evaluation, {
    decision: "exception",
    reviewerRole: "generic-reviewer",
    rationale: "Attempting to approve outside the declared authority boundary.",
    boundResponseHash: evaluation.receipt.responseHash,
    boundRuleSetHash: evaluation.receipt.ruleSetHash,
    coveredReviewRuleIds: ["minor-account-delete-human-review"]
  }), /not authorized/);
});
