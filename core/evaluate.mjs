import { BASE_CONTRACT, DESIGN_REFERENCE, EXTENSIONS, CONTRACT_MANIFEST } from "../generated/contracts.mjs";
import { canonicalJson, deepClone, hashValue } from "./canonical.mjs";

const CONTEXT_FIELDS = BASE_CONTRACT.contextFields;

function normalizeInput(raw = {}) {
  const nestedSituation = raw.situation && typeof raw.situation === "object" ? raw.situation : {};
  const context = raw.context && typeof raw.context === "object" ? raw.context : {};
  const situation = {};
  situation.summary = String(nestedSituation.summary || (typeof raw.situation === "string" ? raw.situation : "") || "");
  for (const field of CONTEXT_FIELDS) situation[field] = String(nestedSituation[field] ?? context[field] ?? "");

  return {
    schemaVersion: raw.schemaVersion ?? 1,
    situation,
    enabledExtensions: [...new Set(raw.enabledExtensions || raw.extensions || [])].sort(),
    draft: deepClone(raw.draft || raw.content || {}),
    humanDecision: raw.humanDecision ? deepClone(raw.humanDecision) : null
  };
}

function contractIntegrityErrors() {
  const errors = [];
  if (hashValue(BASE_CONTRACT) !== CONTRACT_MANIFEST.base.hash) errors.push("BASE_CONTRACT_INTEGRITY");
  if (hashValue(DESIGN_REFERENCE) !== CONTRACT_MANIFEST.designReference.hash) errors.push("DESIGN_REFERENCE_INTEGRITY");
  for (const [key, extension] of Object.entries(EXTENSIONS)) {
    if (!CONTRACT_MANIFEST.extensions[key] || hashValue(extension) !== CONTRACT_MANIFEST.extensions[key].hash) {
      errors.push(`EXTENSION_INTEGRITY:${key}`);
    }
  }
  return errors;
}

function boundaryErrors(input) {
  const errors = contractIntegrityErrors();
  for (const field of CONTEXT_FIELDS) {
    if (!input.situation[field]) errors.push(`MISSING_CONTEXT:${field}`);
  }
  if (!BASE_CONTRACT.supportedLocales.includes(input.situation.locale)) errors.push(`UNSUPPORTED_LOCALE:${input.situation.locale || "missing"}`);
  for (const extension of input.enabledExtensions) {
    if (!EXTENSIONS[extension]) errors.push(`UNKNOWN_EXTENSION:${extension}`);
    else if (EXTENSIONS[extension].domain !== input.situation.domain) errors.push(`EXTENSION_OUT_OF_SCOPE:${extension}`);
  }
  return errors;
}

function matches(context, match) {
  return Object.entries(match).every(([field, expected]) => context[field] === expected);
}

function resolveKind(input) {
  for (const kind of BASE_CONTRACT.experienceKinds) {
    if (matches(input.situation, kind.match)) {
      return { kind, source: "deterministic_contract", contract: BASE_CONTRACT.$id, matchedFields: Object.keys(kind.match) };
    }
  }

  for (const [extensionKey, extension] of Object.entries(EXTENSIONS)) {
    for (const kind of extension.experienceKinds || []) {
      if (!matches(input.situation, kind.match)) continue;
      if (!input.enabledExtensions.includes(extensionKey)) {
        return { kind: null, source: "deterministic_contract", missingExtension: extensionKey, candidateKind: kind.id, matchedFields: Object.keys(kind.match) };
      }
      return { kind, source: "deterministic_contract", contract: extension.$id, extensionKey, matchedFields: Object.keys(kind.match) };
    }
  }
  return { kind: null, source: "deterministic_contract", matchedFields: [] };
}

function assembleResponse(kindId, input) {
  if (kindId === "discovery.collection_row") {
    const rowTitle = String(input.draft.rowTitle || "");
    return {
      component: {
        id: "collection-row",
        version: "0.1.0",
        variables: {
          rowTitle,
          itemCount: 4,
          itemAspectRatio: "16:9"
        }
      },
      design: {
        layout: "horizontal-collection",
        tokens: { background: "prototype.surface.dark", gap: "prototype.space.row" },
        publicReferenceTreatment: "inform_only"
      },
      language: { rowTitle },
      interaction: {
        readingOrder: ["rowTitle", "items"],
        itemNavigation: "sequential"
      },
      accessibility: {
        role: "region",
        accessibleName: rowTitle,
        itemLabelsRequired: true
      }
    };
  }

  if (kindId === "decision.destructive_confirmation") {
    return {
      component: {
        id: "destructive-confirmation",
        version: "0.1.0",
        variables: {
          title: "Remove the Kids profile?",
          body: "This removes the profile, its viewing activity, and its saved titles from this account.",
          safeAction: "Keep profile",
          destructiveAction: "Remove profile"
        }
      },
      design: {
        layout: "focused-dialog",
        tokens: { surface: "prototype.surface.raised", danger: "prototype.intent.danger" }
      },
      language: {
        title: "Remove the Kids profile?",
        body: "This removes the profile, its viewing activity, and its saved titles from this account.",
        safeAction: "Keep profile",
        destructiveAction: "Remove profile"
      },
      interaction: {
        role: "alertdialog",
        initialFocus: "safeAction",
        escapeAction: "safeAction"
      },
      accessibility: {
        role: "alertdialog",
        titleNamed: true,
        consequenceDescribed: true,
        destructiveActionIsNotDefaultFocus: true
      }
    };
  }

  if (kindId === "recovery.blocking_interruption") {
    const terms = EXTENSIONS.games.terminology;
    return {
      component: {
        id: "blocking-recovery-notice",
        version: "0.1.0",
        variables: {
          title: terms.controllerDisconnectedTitle,
          body: terms.controllerDisconnectedBody,
          action: terms.controllerReconnectAction
        }
      },
      design: {
        layout: "blocking-status-notice",
        tokens: { surface: "prototype.surface.overlay", accent: "prototype.intent.interruption" }
      },
      language: {
        title: terms.controllerDisconnectedTitle,
        body: terms.controllerDisconnectedBody,
        action: terms.controllerReconnectAction
      },
      interaction: {
        recoveryActions: [{ id: "reconnect-controller", label: terms.controllerReconnectAction }],
        blocksPlay: true
      },
      accessibility: {
        role: "status",
        liveRegion: "polite",
        stateNamedInText: true
      }
    };
  }
  return null;
}

function applies(rule, kindId, context) {
  const scope = rule.scope || {};
  if (scope.experienceKinds && !scope.experienceKinds.includes(kindId)) return false;
  if (scope.locales && !scope.locales.includes(context.locale)) return false;
  if (scope.domains && !scope.domains.includes(context.domain)) return false;
  return true;
}

function makeFinding(rule, outcome, message = rule.message, extra = {}) {
  return {
    id: `finding:${rule.id}`,
    ruleId: rule.id,
    authority: rule.authority.type,
    treatment: rule.treatment,
    outcome,
    path: rule.params.path || "",
    message,
    repair: null,
    ...extra
  };
}

function evaluateRule(rule, { input, kindId, response }) {
  if (rule.predicate === "record_observation") return makeFinding(rule, "INFORM");

  if (rule.predicate === "required_slots") {
    const missing = rule.params.required.filter((slot) => !response?.[slot]);
    if (kindId === "discovery.collection_row" && !response?.language?.rowTitle) missing.push("language.rowTitle");
    return makeFinding(rule, missing.length ? "FAIL" : "PASS", missing.length ? `Missing required response slots: ${missing.join(", ")}.` : rule.message);
  }

  if (rule.predicate === "exact_term_case") {
    const before = String(input.draft.rowTitle || "");
    const hasLowercaseTv = /\btv\b/i.test(before) && !/\bTV\b/.test(before);
    if (!hasLowercaseTv) return makeFinding(rule, "PASS");
    const after = before
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => /^tv$/i.test(word) ? "TV" : `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
      .join(" ");
    return makeFinding(rule, "FAIL", rule.message, {
      repair: { repairId: "repair:tv-uppercase", bounded: true, path: "/draft/rowTitle", before, after }
    });
  }

  if (rule.predicate === "explicit_object") {
    const values = [response?.language?.title, response?.language?.destructiveAction];
    const valid = values.every((value) => String(value || "").toLowerCase().includes(rule.params.object));
    return makeFinding(rule, valid ? "PASS" : "FAIL");
  }

  if (rule.predicate === "safe_initial_focus") {
    return makeFinding(rule, response?.interaction?.initialFocus === rule.params.expected ? "PASS" : "FAIL");
  }

  if (rule.predicate === "context_review_gate") {
    const gateContext = Object.fromEntries(Object.entries(rule.params).filter(([key]) => key !== "requiredReviewerRoles"));
    const triggered = Object.entries(gateContext).every(([key, value]) => input.situation[key] === value);
    return makeFinding(rule, triggered ? "REVIEW_REQUIRED" : "PASS", rule.message, triggered ? {
      requiredReviewerRoles: [...(rule.params.requiredReviewerRoles || [])]
    } : {});
  }

  if (rule.predicate === "state_named") {
    const valid = String(response?.language?.title || "").toLowerCase().includes(rule.params.state);
    return makeFinding(rule, valid ? "PASS" : "FAIL");
  }

  if (rule.predicate === "one_recovery_action") {
    const count = response?.interaction?.recoveryActions?.length || 0;
    return makeFinding(rule, count === rule.params.count ? "PASS" : "FAIL");
  }

  if (rule.predicate === "live_region") {
    return makeFinding(rule, response?.accessibility?.liveRegion === rule.params.politeness ? "PASS" : "FAIL");
  }

  throw new Error(`Runtime predicate registry drift: ${rule.predicate}`);
}

function activeRules(input, resolution) {
  const rules = [...BASE_CONTRACT.rules];
  if (resolution.extensionKey) rules.push(...(EXTENSIONS[resolution.extensionKey].rules || []));
  return rules;
}

function activeContractRecords(input, resolution) {
  const contracts = [{
    id: BASE_CONTRACT.$id,
    version: BASE_CONTRACT.version,
    hash: CONTRACT_MANIFEST.base.hash,
    authority: BASE_CONTRACT.authority.type
  }];
  const extensions = [];
  if (resolution.extensionKey) {
    const extension = EXTENSIONS[resolution.extensionKey];
    extensions.push({
      id: extension.$id,
      version: extension.version,
      hash: CONTRACT_MANIFEST.extensions[resolution.extensionKey].hash,
      authority: extension.authority.type
    });
  }
  return { contracts, extensions };
}

function aggregateStatus(findings) {
  const executable = findings.filter((finding) => finding.authority !== "public_observation");
  if (executable.some((finding) => finding.outcome === "FAIL")) return "FAIL";
  if (executable.some((finding) => finding.outcome === "REVIEW_REQUIRED")) return "REVIEW_REQUIRED";
  return "PASS";
}

function releaseFor(status, humanDecision, findings) {
  if (status === "FAIL") return { shippable: false, reason: "exact_contract_failure" };
  if (status === "UNKNOWN") return { shippable: false, reason: "authority_boundary_incomplete" };
  if (status === "PASS") return { shippable: true, reason: "prototype_contract_pass" };
  const reviewIds = findings.filter((finding) => finding.outcome === "REVIEW_REQUIRED").map((finding) => finding.ruleId);
  const requiredRoles = [...new Set(findings
    .filter((finding) => finding.outcome === "REVIEW_REQUIRED")
    .flatMap((finding) => finding.requiredReviewerRoles || []))];
  const roleAuthorized = !requiredRoles.length || requiredRoles.includes(humanDecision?.reviewerRole);
  const covered = humanDecision?.decision === "exception"
    && roleAuthorized
    && reviewIds.every((id) => humanDecision.coveredReviewRuleIds?.includes(id));
  return covered
    ? { shippable: true, reason: "reviewed_prototype_exception" }
    : { shippable: false, reason: humanDecision ? "human_revision_or_incomplete_exception" : "human_decision_required" };
}

function makeReceipt({ input, status, reasonCodes, resolution, response, findings, humanDecision }) {
  const records = activeContractRecords(input, resolution);
  const rules = activeRules(input, resolution);
  const inputHash = hashValue(input);
  const context = Object.fromEntries(CONTEXT_FIELDS.map((field) => [field, input.situation[field]]));
  const ruleSetHash = hashValue({ contracts: records, rules });
  const evaluationId = hashValue({ inputHash, ruleSetHash });
  const receipt = {
    receiptVersion: 1,
    evaluationId,
    inputHash,
    contextHash: hashValue(context),
    experienceKind: resolution.kind?.id || null,
    contracts: records.contracts,
    extensions: records.extensions,
    ruleSetHash,
    responseHash: response ? hashValue(response) : null,
    findingsHash: hashValue(findings),
    status,
    reasonCodes,
    humanDecision: humanDecision ? deepClone(humanDecision) : null
  };
  receipt.receiptHash = hashValue(receipt);
  return receipt;
}

function makeUnknown(input, resolution, reasonCodes) {
  const message = reasonCodes.some((code) => code.startsWith("UNSUPPORTED_LOCALE"))
    ? "No adopted contract covers this locale. The evaluator will not apply en-US rules globally."
    : reasonCodes.some((code) => code.startsWith("MISSING_EXTENSION"))
      ? "The situation matches a domain kind, but its adopted extension is not active."
      : "The evaluation boundary is incomplete, so no final language is emitted.";
  const findings = [{
    id: "finding:evaluation-boundary",
    ruleId: "evaluation-boundary",
    authority: "adopted_for_prototype",
    treatment: "enforce",
    outcome: "UNKNOWN",
    path: "",
    message,
    repair: null
  }];
  const receipt = makeReceipt({ input, status: "UNKNOWN", reasonCodes, resolution, response: null, findings, humanDecision: null });
  return {
    evaluationVersion: 1,
    evaluationId: receipt.evaluationId,
    input,
    status: "UNKNOWN",
    reasonCodes,
    selection: {
      experienceKind: null,
      source: resolution.source,
      matchedFields: resolution.matchedFields || [],
      candidateKind: resolution.candidateKind || null
    },
    context: deepClone(input.situation),
    response: null,
    findings,
    why: { appliedRuleIds: [], reviewRuleIds: [], informationalRuleIds: [], skippedRules: [] },
    humanDecision: null,
    receipt,
    release: releaseFor("UNKNOWN", null, findings)
  };
}

export function evaluate(rawInput) {
  const input = normalizeInput(rawInput);
  const errors = boundaryErrors(input);
  const resolution = resolveKind(input);
  if (resolution.missingExtension) errors.push(`MISSING_EXTENSION:${resolution.missingExtension}`);
  if (!resolution.kind && !resolution.missingExtension) errors.push("NO_AUTHORIZED_EXPERIENCE_KIND");
  if (errors.length) return makeUnknown(input, resolution, [...new Set(errors)].sort());

  const kindId = resolution.kind.id;
  const response = assembleResponse(kindId, input);
  const rules = activeRules(input, resolution);
  const findings = [];
  const skippedRules = [];
  for (const rule of rules) {
    if (!applies(rule, kindId, input.situation)) {
      skippedRules.push({ ruleId: rule.id, reason: "out_of_scope" });
      continue;
    }
    findings.push(evaluateRule(rule, { input, kindId, response }));
  }

  const status = aggregateStatus(findings);
  const reasonCodes = findings
    .filter((finding) => finding.outcome === "FAIL" || finding.outcome === "REVIEW_REQUIRED")
    .map((finding) => `${finding.outcome}:${finding.ruleId}`);
  const receipt = makeReceipt({ input, status, reasonCodes, resolution, response, findings, humanDecision: null });
  return {
    evaluationVersion: 1,
    evaluationId: receipt.evaluationId,
    input,
    status,
    reasonCodes,
    selection: {
      experienceKind: kindId,
      source: resolution.source,
      contract: resolution.contract,
      matchedFields: resolution.matchedFields
    },
    context: deepClone(input.situation),
    response,
    findings,
    why: {
      appliedRuleIds: findings.filter((finding) => finding.outcome !== "INFORM" && finding.outcome !== "REVIEW_REQUIRED").map((finding) => finding.ruleId),
      reviewRuleIds: findings.filter((finding) => finding.outcome === "REVIEW_REQUIRED").map((finding) => finding.ruleId),
      informationalRuleIds: findings.filter((finding) => finding.outcome === "INFORM").map((finding) => finding.ruleId),
      skippedRules
    },
    humanDecision: null,
    receipt,
    release: releaseFor(status, null, findings)
  };
}

export function repair(rawInput, findingId) {
  const original = evaluate(rawInput);
  const finding = original.findings.find((item) => item.id === findingId || item.ruleId === findingId);
  if (!finding?.repair?.bounded) throw new Error(`No bounded repair is authorized for ${findingId}`);
  const repairedInput = deepClone(original.input);
  if (finding.repair.path === "/draft/rowTitle") {
    repairedInput.draft.rowTitle = finding.repair.after;
    if (/\btv\b/i.test(repairedInput.situation.summary)) {
      repairedInput.situation.summary = repairedInput.situation.summary.replace(/\btv\b/gi, "TV");
    }
  } else {
    throw new Error(`Unsupported bounded repair path ${finding.repair.path}`);
  }
  return {
    input: repairedInput,
    evaluation: evaluate(repairedInput),
    repair: { findingId: finding.id, before: finding.repair.before, after: finding.repair.after }
  };
}

export function recordHumanDecision(evaluation, rawDecision) {
  const check = verifyReceipt(evaluation);
  if (!check.valid) throw new Error(`Cannot bind a decision to an invalid evaluation: ${check.errors.join(", ")}`);
  if (["FAIL", "UNKNOWN"].includes(evaluation.status)) throw new Error(`Human judgment cannot override ${evaluation.status}`);

  const decision = deepClone(rawDecision || {});
  if (!new Set(["approve", "reject", "exception", "request_revision"]).has(decision.decision)) throw new Error("Unsupported human decision");
  if (!decision.reviewerRole || !decision.rationale) throw new Error("Human decisions require a reviewer role and rationale");
  const responseHash = decision.boundResponseHash || decision.responseHash;
  const ruleSetHash = decision.boundRuleSetHash || decision.ruleSetHash;
  if (responseHash !== evaluation.receipt.responseHash || ruleSetHash !== evaluation.receipt.ruleSetHash) {
    throw new Error("Human decision is stale: response or rule-set hash does not match");
  }
  const requiredRoles = [...new Set(evaluation.findings
    .filter((finding) => finding.outcome === "REVIEW_REQUIRED")
    .flatMap((finding) => finding.requiredReviewerRoles || []))];
  if (decision.decision === "exception" && requiredRoles.length && !requiredRoles.includes(decision.reviewerRole)) {
    throw new Error(`Reviewer role ${decision.reviewerRole} is not authorized; required: ${requiredRoles.join(", ")}`);
  }

  const boundDecision = {
    decision: decision.decision,
    reviewerRole: decision.reviewerRole,
    rationale: decision.rationale,
    boundResponseHash: responseHash,
    boundRuleSetHash: ruleSetHash,
    coveredReviewRuleIds: [...new Set(decision.coveredReviewRuleIds || [])].sort()
  };
  const next = deepClone(evaluation);
  next.humanDecision = boundDecision;
  next.receipt.humanDecision = boundDecision;
  delete next.receipt.receiptHash;
  next.receipt.receiptHash = hashValue(next.receipt);
  next.release = releaseFor(next.status, boundDecision, next.findings);
  return next;
}

export function verifyReceipt(evaluation) {
  const errors = [];
  if (!evaluation?.receipt || !evaluation?.input) return { valid: false, errors: ["MISSING_RECEIPT_OR_INPUT"] };
  const receipt = evaluation.receipt;
  const input = normalizeInput(evaluation.input);
  const resolution = resolveKind(input);
  const records = activeContractRecords(input, resolution);
  const rules = activeRules(input, resolution);
  const context = Object.fromEntries(CONTEXT_FIELDS.map((field) => [field, input.situation[field]]));
  const expected = {
    inputHash: hashValue(input),
    contextHash: hashValue(context),
    responseHash: evaluation.response ? hashValue(evaluation.response) : null,
    findingsHash: hashValue(evaluation.findings),
    ruleSetHash: hashValue({ contracts: records, rules })
  };
  for (const [field, value] of Object.entries(expected)) {
    if (receipt[field] !== value) errors.push(`${field.toUpperCase()}_MISMATCH`);
  }
  if (receipt.status !== evaluation.status) errors.push("STATUS_MISMATCH");
  if (canonicalJson(receipt.reasonCodes) !== canonicalJson(evaluation.reasonCodes)) errors.push("REASON_CODES_MISMATCH");
  if (canonicalJson(receipt.humanDecision) !== canonicalJson(evaluation.humanDecision)) errors.push("HUMAN_DECISION_MISMATCH");
  if (evaluation.humanDecision) {
    if (evaluation.humanDecision.boundResponseHash !== receipt.responseHash) errors.push("STALE_HUMAN_RESPONSE_BINDING");
    if (evaluation.humanDecision.boundRuleSetHash !== receipt.ruleSetHash) errors.push("STALE_HUMAN_RULESET_BINDING");
  }
  const receiptWithoutHash = deepClone(receipt);
  const storedHash = receiptWithoutHash.receiptHash;
  delete receiptWithoutHash.receiptHash;
  if (storedHash !== hashValue(receiptWithoutHash)) errors.push("RECEIPT_HASH_MISMATCH");
  if (canonicalJson(evaluation.release) !== canonicalJson(releaseFor(evaluation.status, evaluation.humanDecision, evaluation.findings))) {
    errors.push("RELEASE_STATE_MISMATCH");
  }
  return { valid: errors.length === 0, errors };
}

export function listContracts() {
  return {
    base: deepClone(BASE_CONTRACT),
    extensions: deepClone(EXTENSIONS),
    manifest: deepClone(CONTRACT_MANIFEST),
    designReference: deepClone(DESIGN_REFERENCE)
  };
}
