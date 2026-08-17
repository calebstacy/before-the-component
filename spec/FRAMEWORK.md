# The framework

## The question before the component

Design systems are good at making reusable parts consistent. Public Hawkins practitioner material shows a component lifecycle that includes requests, prioritization, design, engineering, publishing, communication, and support.

That lifecycle begins once a team knows what it needs to make or extend.

**Before the component** studies the decision immediately before that point: what kind of experience belongs here, what language obligations travel with it, which parts can be shared, and which parts require local knowledge or accountable human judgment.

This is an independent framework built from public material. It is not a description of Hawkins or Netflix's internal process, and its prototype rules are not Netflix policy.

## The route

Every situation passes through four questions.

### 1. Purpose

What must this moment help a person do?

Purpose prevents the framework from starting with a familiar component name. “Show a modal” is a proposed implementation. “Understand the consequences before deleting something” is a purpose.

### 2. Content

What must the experience communicate, and in what order?

Content includes facts, required moves, terminology, action labels, and promises the experience must not make. It also includes constraints that affect whether the language can remain true when localized or presented accessibly.

### 3. Context

Which conditions can change the right response?

Relevant context can include product domain, market, platform, consequence, reversibility, available recovery actions, and the stability of the underlying facts.

### 4. Authority

Who is qualified to decide what the shared system cannot safely decide?

Authority is not the same as having more data. A domain content owner, legal partner, localization specialist, accessibility specialist, or product team may hold knowledge and accountability that a reusable rule cannot replace.

## The three experience kinds

The current study uses three kinds because they are structurally different, not because they form a complete taxonomy.

### `discovery.collection_row`

**Purpose:** Help someone understand and explore a meaningful group of choices.

The shared contract can define what makes a collection understandable: a clear organizing idea, an honest label, and sufficient distinction between its items. A domain extension supplies the actual collection logic and vocabulary. A human must decide when the grouping makes an editorial claim that cannot be inferred safely.

### `decision.destructive_confirmation`

**Purpose:** Make consequences clear before a difficult-to-reverse action.

The shared contract can require the object, consequence, reversibility, and explicit action to be named. A domain extension supplies the actual consequence and recovery policy. A human must decide when legal, safety, or policy interpretation changes what can truthfully be promised.

### `recovery.blocking_interruption`

**Purpose:** Explain why progress stopped and offer an accurate next step.

The shared contract can require the interruption, known facts, and valid next action to be stated. A domain extension supplies an approved reason and the actions genuinely available in that context. A human must decide when the cause depends on rights, market, policy, or another unsettled condition.

These identifiers are prototype terms created for this study. They do not come from Netflix or Hawkins.

## The combined response

The framework does not return a component. It returns an **experience contract** and an ownership boundary.

An experience contract records:

- the situation and selected experience kind;
- the purpose the experience must fulfill;
- the required content moves;
- shared terminology and prohibited ambiguity;
- localization, accessibility, legal, policy, or safety constraints;
- permitted domain extension points;
- decisions that require a person;
- the current status.

The contract is meant to be readable by a person and structured enough to be consumed by a tool or agent. The human-readable and structured forms should describe the same decision.

## Ownership

### Shared base

The shared system owns what should remain reusable across domains: semantic intent, required content moves, stable terminology, accessibility obligations, and rules that prevent unsupported claims.

### Domain extension

A domain may add accurate local context through declared extension points. Examples include a market-specific explanation, a product-specific recovery action, or terminology needed by a specialist audience.

An extension adds context to the base; it does not quietly erase the base contract.

### Human decision

The framework defers when a rule lacks the evidence or authority to decide safely. Deferral is a designed response: it names the open question, the responsible kind of owner, and what can proceed while that decision is pending.

## Status

Each receipt has one exact status.

### `PASS`

The response conforms to the active prototype contract.

### `FAIL`

An exact, adopted rule is broken.

### `REVIEW_REQUIRED`

The exact checks hold, but accountable human judgment is still required.

### `UNKNOWN`

The system lacks an authorized experience kind, locale, extension, or intact contract boundary. It emits no final language.

The statuses describe this prototype's reasoning. They are not Netflix workflow states, and a human record never rewrites the system status.

## The receipt

The downloadable receipt makes the decision portable. It records what was standardized, what was extended, what remains unresolved, who should own the unresolved decision, and which constraints shaped the response.

The receipt is not a claim that judgment has been automated. It is evidence that judgment has been located.

## Relationship to public Hawkins material

This framework sits conceptually above the component work described in the public Hawkins practitioner source. It does not extend Hawkins itself and does not claim that Hawkins lacks an equivalent internal practice.

The distinction matters:

- public Hawkins material supplies context about reusable component governance;
- the Netflix role description supplies the public language-systems problem;
- this repository supplies an independent prototype response.

DesignMD is used only as a third-party, reverse-engineered observation. It is not official Netflix or Hawkins documentation.
