import {
  evaluate,
  repair,
  recordHumanDecision,
  verifyReceipt
} from "./core/evaluate.mjs";

const scenarioDefinitions = {
  discovery: {
    title: "A home screen needs a row for newly available series.",
    prompt: "Start with the smallest proof: one exact rule. Then keep going—the next two decisions are where authority becomes visible.",
    draftLabel: "Collection label",
    draftValue: "New tv shows",
    context: {
      domain: "streaming",
      surface: "home",
      locale: "en-US",
      audience: "general",
      goal: "browse",
      object: "collection",
      state: "available",
      risk: "low",
      mode: "conform"
    },
    buildDraft(value) {
      return { rowTitle: value };
    }
  },
  destructive: {
    title: "An account owner is about to remove a Kids profile.",
    prompt: "The component and copy can satisfy exact checks. The audience and consequence still create a human boundary.",
    draftLabel: "Decision request",
    draftValue: "Remove a Kids profile",
    context: {
      domain: "account",
      surface: "profile-management",
      locale: "en-US",
      audience: "minor",
      goal: "remove",
      object: "profile",
      state: "destructive",
      risk: "high",
      mode: "conform"
    },
    buildDraft(value) {
      return { request: value, profileName: "Kids" };
    }
  },
  games: {
    title: "A controller disconnects in the middle of play.",
    prompt: "The shared system recognizes a gap. Only the Games extension is authorized to add this recovery kind.",
    draftLabel: "Interruption",
    draftValue: "Controller disconnected during play",
    context: {
      domain: "games",
      surface: "player",
      locale: "en-US",
      audience: "general",
      goal: "recover",
      object: "controller",
      state: "disconnected",
      risk: "medium",
      mode: "conform"
    },
    buildDraft(value) {
      return { interruption: value };
    }
  }
};

const elements = {
  tabs: [...document.querySelectorAll("[role=tab][data-scenario]")],
  description: document.querySelector("#scenario-description"),
  form: document.querySelector("#situation-form"),
  draftInput: document.querySelector("#draft-input"),
  draftLabel: document.querySelector("#draft-label"),
  localeInput: document.querySelector("#locale-input"),
  extensionWrap: document.querySelector("#extension-wrap"),
  extensionInput: document.querySelector("#extension-input"),
  contextList: document.querySelector("#context-list"),
  status: document.querySelector("#status-badge"),
  route: document.querySelector("#route-line"),
  stage: document.querySelector("#response-stage"),
  actions: document.querySelector("#decision-actions"),
  findings: document.querySelector("#finding-list"),
  authority: document.querySelector("#authority-list"),
  receipt: document.querySelector("#receipt-json"),
  verification: document.querySelector("#receipt-verification"),
  copy: document.querySelector("#copy-json"),
  download: document.querySelector("#download-json"),
  toast: document.querySelector("#toast")
};

let activeScenario = "discovery";
let activeInput = null;
let activeEvaluation = null;
let toastTimer = null;

const statusLanguage = {
  PASS: "PASS · contract holds",
  FAIL: "FAIL · exact rule broke",
  REVIEW_REQUIRED: "REVIEW REQUIRED",
  UNKNOWN: "UNKNOWN · authority missing"
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function escapeHTML(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function makeInput() {
  const definition = scenarioDefinitions[activeScenario];
  return {
    schemaVersion: 1,
    situation: {
      summary: elements.draftInput.value.trim() || definition.draftValue,
      ...definition.context,
      locale: elements.localeInput.value
    },
    enabledExtensions: activeScenario === "games" && elements.extensionInput.checked ? ["games"] : [],
    draft: definition.buildDraft(elements.draftInput.value.trim() || definition.draftValue),
    humanDecision: null
  };
}

function selectedKind(evaluation) {
  return evaluation?.selection?.experienceKind
    || evaluation?.experienceKind
    || evaluation?.response?.experienceKind
    || null;
}

function ruleIdentifier(finding) {
  return finding.ruleId || finding.id || finding.rule_id || "unnamed-rule";
}

function findingOutcome(finding) {
  const outcome = finding.outcome || finding.status || "INFORM";
  if (outcome === "REVIEW") return "REVIEW_REQUIRED";
  return outcome;
}

function responseValue(paths, fallback = "") {
  for (const path of paths) {
    let value = activeEvaluation?.response;
    for (const key of path.split(".")) value = value?.[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return fallback;
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 2300);
}

function loadScenario(key, { focus = false } = {}) {
  clearTimeout(toastTimer);
  elements.toast.classList.remove("visible");
  elements.toast.textContent = "";
  activeScenario = key;
  const definition = scenarioDefinitions[key];
  for (const tab of elements.tabs) {
    const selected = tab.dataset.scenario === key;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  elements.description.innerHTML = `<strong>${escapeHTML(definition.title)}</strong>${escapeHTML(definition.prompt)}`;
  elements.draftLabel.textContent = definition.draftLabel;
  elements.draftInput.value = definition.draftValue;
  elements.localeInput.value = "en-US";
  elements.extensionWrap.hidden = key !== "games";
  elements.extensionInput.checked = false;
  renderContext(definition.context);
  runEvaluation();
}

function renderContext(context) {
  elements.contextList.replaceChildren();
  for (const [key, value] of Object.entries({ ...context, locale: elements.localeInput.value })) {
    const term = document.createElement("dt");
    term.textContent = key;
    const description = document.createElement("dd");
    description.textContent = value;
    elements.contextList.append(term, description);
  }
}

async function runEvaluation(input = makeInput()) {
  activeInput = clone(input);
  try {
    activeEvaluation = await Promise.resolve(evaluate(activeInput));
    renderEvaluation();
  } catch (error) {
    console.error(error);
    activeEvaluation = {
      status: "UNKNOWN",
      reasonCodes: ["EVALUATOR_ERROR"],
      selection: { experienceKind: null, source: "fail_closed" },
      response: null,
      findings: [{ ruleId: "runtime-integrity", outcome: "UNKNOWN", message: error.message, authority: "system" }],
      receipt: null
    };
    renderEvaluation();
  }
}

function renderEvaluation() {
  const evaluation = activeEvaluation;
  const status = evaluation?.status || "UNKNOWN";
  const kind = selectedKind(evaluation);

  elements.status.dataset.status = status;
  elements.status.textContent = statusLanguage[status] || status;
  const routeKind = kind ? `<code>${escapeHTML(kind)}</code>` : `<code>no authorized kind</code>`;
  elements.route.innerHTML = `<span>typed situation</span><span class="route-arrow">→</span>${routeKind}<span class="route-arrow">→</span><span>${status === "UNKNOWN" ? "safe abstention" : "combined response"}</span>`;

  renderStage(status, kind);
  renderActions(status);
  renderFindings();
  renderAuthority();
  renderReceipt();
}

function renderStage(status, kind) {
  if (status === "UNKNOWN" || !kind) {
    const isLocale = activeInput?.situation?.locale !== "en-US";
    const title = isLocale ? "No authorized language contract for this locale" : "The shared system stops here";
    const body = isLocale
      ? "This prototype has only adopted en-US rules. It will not pretend those rules travel unchanged."
      : "The situation is legible, but no active authority may assemble the final component and language.";
    elements.stage.innerHTML = `<div class="unknown-shell"><div class="unknown-mark" aria-hidden="true">?</div><h4>${escapeHTML(title)}</h4><p>${escapeHTML(body)}</p></div>`;
    return;
  }

  if (kind === "discovery.collection_row") {
    const title = responseValue([
      "component.variables.rowTitle",
      "component.variables.title",
      "language.rowTitle",
      "language.title",
      "languageSlots.rowTitle.exactText",
      "language_slots.row_title.exact_text"
    ], activeInput.draft.rowTitle);
    elements.stage.innerHTML = `
      <div class="collection-preview">
        <div class="preview-brand"><span>Candidate collection row</span><span>Home · en-US</span></div>
        <h4>${escapeHTML(title)}</h4>
        <div class="poster-row" aria-label="Four fictional content tiles">
          <div class="poster">North Line</div><div class="poster">Second Light</div><div class="poster">Palisade</div><div class="poster">Salt &amp; Ember</div>
        </div>
      </div>`;
    return;
  }

  if (kind === "decision.destructive_confirmation") {
    const title = responseValue(["component.variables.title", "language.title"], "Remove the Kids profile?");
    const body = responseValue(["component.variables.body", "language.body"], "This removes the profile, its viewing activity, and its saved titles from this account.");
    const safeAction = responseValue(["component.variables.safeAction", "language.safeAction"], "Keep profile");
    const destructiveAction = responseValue(["component.variables.destructiveAction", "language.destructiveAction"], "Remove profile");
    elements.stage.innerHTML = `
      <div class="dialog-preview" role="img" aria-label="Preview of an alert dialog whose safe action receives initial focus">
        <p class="dialog-kicker">Candidate alert dialog · human review still required</p>
        <h4>${escapeHTML(title)}</h4>
        <p>${escapeHTML(body)}</p>
        <div class="dialog-actions"><button tabindex="-1" class="preview-button primary-focus">${escapeHTML(safeAction)}</button><button tabindex="-1" class="preview-button danger">${escapeHTML(destructiveAction)}</button></div>
      </div>`;
    return;
  }

  const title = responseValue(["component.variables.title", "language.title"], "Controller disconnected");
  const body = responseValue(["component.variables.body", "language.body"], "Reconnect a controller to continue.");
  const action = responseValue(["component.variables.action", "language.action"], "Reconnect controller");
  elements.stage.innerHTML = `
    <div class="recovery-preview" role="img" aria-label="Preview of a controller recovery notice">
      <div class="controller-icon" aria-hidden="true"></div>
      <div><h4>${escapeHTML(title)}</h4><p>${escapeHTML(body)}</p><button tabindex="-1">${escapeHTML(action)}</button></div>
    </div>`;
}

function renderActions(status) {
  elements.actions.replaceChildren();

  if (activeScenario === "discovery" && status === "FAIL") {
    const repairable = (activeEvaluation.findings || []).find((finding) => finding.repairable || finding.repair || ruleIdentifier(finding).toLowerCase().includes("tv"));
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button accent";
    button.textContent = "Apply the bounded repair → New TV Shows";
    button.addEventListener("click", () => applyRepair(repairable));
    elements.actions.append(button);
  }

  if (activeScenario === "discovery" && status === "PASS") {
    const note = document.createElement("div");
    note.className = "human-record";
    note.textContent = "The response conforms to this prototype contract. PASS is not a claim of Netflix approval.";
    const next = document.createElement("button");
    next.type = "button";
    next.className = "action-button accent";
    next.textContent = "Next: see the human boundary";
    next.addEventListener("click", () => loadScenario("destructive"));
    elements.actions.append(note, next);
  }

  if (activeScenario === "games" && status === "UNKNOWN" && !elements.extensionInput.checked && activeInput.situation.locale === "en-US") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button accent";
    button.textContent = "Enable the Games extension";
    button.addEventListener("click", () => {
      elements.extensionInput.checked = true;
      runEvaluation();
    });
    elements.actions.append(button);
  }

  if (status === "REVIEW_REQUIRED") {
    if (activeEvaluation.humanDecision) {
      const record = document.createElement("div");
      record.className = "human-record";
      record.textContent = `Human record: ${activeEvaluation.humanDecision.decision}. The system result remains ${status}.`;
      const next = document.createElement("button");
      next.type = "button";
      next.className = "action-button accent";
      next.textContent = "Next: see a domain extension";
      next.addEventListener("click", () => loadScenario("games"));
      elements.actions.append(record, next);
    } else {
      const exception = document.createElement("button");
      exception.type = "button";
      exception.className = "action-button";
      exception.textContent = "Record a reviewed exception";
      exception.addEventListener("click", () => addHumanDecision("exception"));
      const revise = document.createElement("button");
      revise.type = "button";
      revise.className = "action-button";
      revise.textContent = "Request revision";
      revise.addEventListener("click", () => addHumanDecision("request_revision"));
      elements.actions.append(exception, revise);
    }
  }

  if (!elements.actions.childElementCount) {
    const note = document.createElement("div");
    note.className = "human-record";
    if (status === "PASS") note.textContent = "The response conforms to this prototype contract. PASS is not a claim of Netflix approval.";
    if (status === "UNKNOWN") note.textContent = "No final language is emitted when contract authority is missing.";
    if (status === "FAIL") note.textContent = "This candidate cannot ship until the exact failure is resolved and checked again.";
    elements.actions.append(note);
  }
}

async function applyRepair(finding) {
  try {
    const result = await Promise.resolve(repair(activeInput, finding ? ruleIdentifier(finding) : "tv-uppercase"));
    const repairedInput = result?.input || result?.repairedInput || (result?.situation ? result : null);
    if (repairedInput) {
      elements.draftInput.value = repairedInput.draft?.rowTitle || "New TV Shows";
      await runEvaluation(repairedInput);
    } else if (result?.status) {
      activeEvaluation = result;
      activeInput = result.input || { ...activeInput, draft: { ...activeInput.draft, rowTitle: "New TV Shows" } };
      elements.draftInput.value = activeInput.draft.rowTitle;
      renderEvaluation();
    } else {
      const fallback = clone(activeInput);
      fallback.situation.summary = fallback.situation.summary.replace(/\btv\b/gi, "TV");
      fallback.draft.rowTitle = fallback.draft.rowTitle.replace(/\btv\b/gi, "TV");
      elements.draftInput.value = fallback.draft.rowTitle;
      await runEvaluation(fallback);
    }
    showToast("Repair applied and the exact rule ran again.");
  } catch (error) {
    console.error(error);
    showToast("The repair could not be applied.");
  }
}

async function addHumanDecision(decision) {
  const reviewIds = (activeEvaluation.findings || [])
    .filter((finding) => findingOutcome(finding) === "REVIEW_REQUIRED")
    .map(ruleIdentifier);
  const record = {
    decision,
    reviewerRole: "account-domain-content-owner",
    rationale: decision === "exception"
      ? "Demonstration only: an accountable reviewer accepted this exact response."
      : "Demonstration only: an accountable reviewer requested another pass.",
    responseHash: activeEvaluation.receipt?.responseHash,
    ruleSetHash: activeEvaluation.receipt?.ruleSetHash,
    boundResponseHash: activeEvaluation.receipt?.responseHash,
    boundRuleSetHash: activeEvaluation.receipt?.ruleSetHash,
    coveredReviewRuleIds: reviewIds
  };
  try {
    activeEvaluation = await Promise.resolve(recordHumanDecision(activeEvaluation, record));
    renderEvaluation();
    showToast("Human judgment recorded separately from the system result.");
  } catch (error) {
    console.error(error);
    showToast("The human record could not be bound to this receipt.");
  }
}

function renderFindings() {
  elements.findings.replaceChildren();
  const findings = activeEvaluation?.findings || [];
  const visible = findings.length ? findings : (activeEvaluation?.reasonCodes || []).map((code) => ({ ruleId: code, outcome: activeEvaluation.status, message: "The evaluator stopped before it could assemble a final response." }));
  for (const finding of visible) {
    const item = document.createElement("li");
    const outcome = findingOutcome(finding);
    item.dataset.outcome = outcome;
    const title = document.createElement("strong");
    title.textContent = `${ruleIdentifier(finding)} · ${outcome}`;
    const message = document.createElement("span");
    message.textContent = finding.reason || finding.message || "Rule evaluated.";
    item.append(title, message);
    elements.findings.append(item);
  }
}

function renderAuthority() {
  elements.authority.replaceChildren();
  const receipt = activeEvaluation?.receipt || {};
  const kind = selectedKind(activeEvaluation) || "unresolved";
  const requiredReviewRoles = [...new Set((activeEvaluation?.findings || [])
    .filter((finding) => finding.outcome === "REVIEW_REQUIRED")
    .flatMap((finding) => finding.requiredReviewerRoles || []))];
  const humanOwner = activeEvaluation?.humanDecision
    ? `${activeEvaluation.humanDecision.reviewerRole} · record bound`
    : requiredReviewRoles.length
      ? `${requiredReviewRoles.join(", ")} · required`
      : "not required";
  const entries = [
    ["Route", activeEvaluation?.selection?.source || "deterministic contract"],
    ["Kind", kind],
    ["Base", "adopted for prototype"],
    ["Extension", activeInput.enabledExtensions.join(", ") || "none active"],
    ["Human", humanOwner],
    ["Release", activeEvaluation?.release?.shippable ? "shippable in demo" : "not shippable"]
  ];
  if (receipt.ruleSetHash) entries.push(["Rule set", String(receipt.ruleSetHash).slice(0, 20) + "…"]);
  for (const [term, description] of entries) {
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    dd.textContent = description;
    elements.authority.append(dt, dd);
  }
}

function renderReceipt() {
  const portable = activeEvaluation || {
    status: activeEvaluation?.status,
    reasonCodes: activeEvaluation?.reasonCodes,
    note: "No receipt could be completed because the evaluation boundary is incomplete."
  };
  elements.receipt.textContent = JSON.stringify(portable, null, 2);
  try {
    const result = verifyReceipt(activeEvaluation);
    const valid = typeof result === "boolean" ? result : result?.valid;
    elements.verification.textContent = valid ? "✓ Hashes recompute against this exact response" : "Receipt is intentionally incomplete or invalid";
    elements.verification.style.color = valid ? "var(--green)" : "var(--amber)";
  } catch {
    elements.verification.textContent = "Receipt is intentionally incomplete at this boundary";
    elements.verification.style.color = "var(--amber)";
  }
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  renderContext({ ...scenarioDefinitions[activeScenario].context, locale: elements.localeInput.value });
  runEvaluation();
});

elements.extensionInput.addEventListener("change", () => runEvaluation());

for (const tab of elements.tabs) {
  tab.addEventListener("click", () => loadScenario(tab.dataset.scenario));
  tab.addEventListener("keydown", (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = elements.tabs.indexOf(tab);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? elements.tabs.length - 1
      : (current + (event.key === "ArrowRight" ? 1 : -1) + elements.tabs.length) % elements.tabs.length;
    loadScenario(elements.tabs[next].dataset.scenario, { focus: true });
  });
}

elements.copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(elements.receipt.textContent);
    showToast("Receipt JSON copied.");
  } catch {
    showToast("Clipboard access is unavailable here.");
  }
});

elements.download.addEventListener("click", () => {
  const blob = new Blob([elements.receipt.textContent], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `before-the-component-${activeScenario}-receipt.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  showToast("Receipt downloaded.");
});

loadScenario("discovery");

// Deliberately exposed for the local parity check and for readers inspecting the study.
window.beforeTheComponent = {
  get input() { return clone(activeInput); },
  get evaluation() { return clone(activeEvaluation); },
  evaluate: (input) => evaluate(clone(input))
};
