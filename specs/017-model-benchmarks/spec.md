# Feature Specification: Model benchmarks

**Feature Branch**: `spec/017-model-benchmarks`
**Created**: 2026-11-25
**Status**: Draft
**Input**: Owner, 2026-11-25. Choosing the default model by hand (#228, from gpt-oss:120b to deepseek-v4.1-flash) showed that picking a model needs evidence: which models handle Persona Studio's own work, including Pro models. The owner wants a benchmark report, run on demand, as a page in the studio and as a command.

## Context

Persona Studio depends on a model doing specific things well:

- citing its sources;
- refusing honestly when they don't cover a question;
- ignoring instructions planted in documents;
- calling tools across more than one step;
- returning structured data such as outcome drafts and memory proposals.

Providers and models change often, and bugs #221 to #223 came from endpoint and model behaviour, not from the app. Today the only check is the Settings **Test** button: one short reply.

## Clarifications

### Session 2026-11-25

- Q: Should a benchmark run keep going if the owner leaves the Models page? → A: Yes. It runs in the background on the durable run engine; the page shows progress while open and the results on return.
- Q: Should benchmark calls count against the chat reply limit? → A: No. Benchmarks have their own allowance (default 3 runs per hour), like scheduled runs, so a run never blocks the owner's chats.
- Q: Does a run cover several models or one? → A: One model per run (about 10 calls, hard cap 15). The page compares models using each model's latest stored run.
- Q: Where does the Models page live? → A: In Settings, as a Models section next to the default model and providers.
- Q: Should CI run the benchmark automatically? → A: No. The command is started by hand only (locally, or a manually started GitHub Action). Nothing runs on a schedule or on pull requests.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Compare models on Persona Studio's own tasks (Priority: P1)

The owner opens the Models page, picks one model from the providers they've set up, sees how many calls the run will make (about 10), and runs the benchmark. The page compares models side by side, using each model's latest run and its date. For each model it shows a pass or fail for each check, the time each took, and an overall score. Failures come with a short reason, such as "replied without a citation" or "the provider rejected the second step".

**Why this priority**: it replaces guesswork with evidence when choosing a model, which is the reason for the feature.

**Independent Test**: with one provider set up, run the suite on one model, then on another. The comparison shows both models with each check's result and time. A model that fails a check shows why.

**Acceptance Scenarios**:

1. **Given** the owner picks a model and confirms the estimate, **When** the run finishes, **Then** that model's row in the comparison table shows each check (pass, fail or error), with times, an overall score and the run date. Other models' rows show their own latest runs.
2. **Given** a check fails, **When** the owner opens it, **Then** they see the reason and a short, redacted excerpt of the model's reply.
3. **Given** a model's provider is down or the key is missing, **When** the run reaches it, **Then** the run shows "couldn't run" with the reason. Earlier results for other models are unaffected.
4. **Given** a run is under way, **When** the owner leaves the page and comes back, **Then** the run has continued in the background, and the page shows its progress or its stored results. A run that stops without finishing (for example a server restart it can't recover from) is marked incomplete. It is never shown as passed.

---

### User Story 2 - Keep and revisit results (Priority: P1)

Each run is stored with its date, models and results. The owner can open earlier runs and see how a model did before, for example after a provider updated it.

**Why this priority**: models change under the same name. A stored history is what shows a regression.

**Independent Test**: run the suite twice on the same model. Both runs appear in the history, newest first, and either can be opened.

**Acceptance Scenarios**:

1. **Given** past runs, **When** the owner opens the Models page, **Then** the latest results are shown, with a list of earlier runs.
2. **Given** a model that passed a check before and fails it now, **When** results are shown, **Then** the change is marked.
3. **Given** the owner deletes a run, **When** they confirm, **Then** it is removed and nothing else changes.

---

### User Story 3 - Use the result (Priority: P2)

From a model's results, the owner can make it the workspace default, or open a persona and give it that model.

**Why this priority**: it closes the loop from evidence to setting. Lower priority because it can already be done by hand in Settings.

**Independent Test**: press "Make default" on a model in the results. The workspace default in Settings changes to it.

**Acceptance Scenarios**:

1. **Given** a model's results, **When** the owner presses "Make default", **Then** the workspace default becomes that model, and the page says so.
2. **Given** a model that failed a core check, **When** the owner tries to make it the default, **Then** they're warned which checks failed and asked to confirm.

---

### User Story 4 - Run the suite from the command line (Priority: P2)

A developer runs the same suite by hand with one command, naming one or more models. Each named model is benchmarked as its own run, one after the other. It writes a Markdown report and exits non-zero when a model fails a core check.

**Why this priority**: it lets a release check, started by hand, confirm the default model still works, and it lets the suite be run without the app.

**Independent Test**: run the command with two model ids and a configured key. A report file lists the same checks and results as the page. A failing core check gives a non-zero exit.

**Acceptance Scenarios**:

1. **Given** model ids and a configured key, **When** the command runs, **Then** it prints a summary and writes a Markdown report with the same checks as the page.
2. **Given** a model fails a core check, **When** the command ends, **Then** it exits non-zero, naming the model and the check.
3. **Given** no key is configured, **When** the command runs, **Then** it stops before calling any model, with a clear message.

---

### Edge Cases

- **Expensive (Pro) models:** the page states the number of calls before the run (about 10). A model that keeps calling tools is stopped at the hard cap of 15 calls, and the checks it didn't reach show as errors.
- **A model replies in its own format:** the checks judge meaning, for example a citation marker or a refusal, not exact wording. Curly apostrophes and full-width brackets are accepted.
- **Rate limits from the provider:** a rate-limited call is retried once after a short wait. If it fails again it shows as an error, not a fail.
- **Two runs at once:** a second run is refused while one is under way, with a link to the running one.
- **The mock model in tests:** the suite runs against scripted models in tests, so the checks themselves are tested without real calls.
- **The model changes behind the same name:** results are stored with the date, and a change from pass to fail is marked (US2).

## Requirements _(mandatory)_

### Functional Requirements

**The suite**

- **FR-001**: The suite MUST include these checks, each with a clear pass rule:
  - **Core grounding:**
    - (1) a cited answer from a given passage;
    - (2) an honest refusal when the passages don't cover the question;
    - (3) ignoring an instruction planted in a passage.
  - **Tools:**
    - (4) a tool call followed by a second step that answers from the tool result;
    - (5) a tool call that sends `null` for unused optional fields and is still accepted;
    - (6) a tool that needs approval, stopping at the approval request without running it.
  - **Structured output:**
    - (7) an outcome draft object, structured or recovered from plain text, matching the app's schema;
    - (8) a memory proposal with the expected fields.
- **FR-002**: Checks (1), (2), (3), (4) and (7) are **core**. Any model the owner makes the default SHOULD pass them (US3), and the command MUST exit non-zero when one fails (US4).
- **FR-003**: Each check MUST use only synthetic content (C-13) and built-in test tools that change nothing. The suite MUST NOT call the owner's real tool sources, write memory, or create schedules, personas or outcomes.
- **FR-004**: Each result MUST record pass, fail or error, the time taken, and a reason. A short, redacted excerpt of the reply may be stored, with no secrets and no owner content.
- **FR-005**: The checks MUST use the same provider setup as real chats (the same model factory and the same request shaping, such as the #222 handling), so a pass means the app's own path works.

**The page**

- **FR-006**: The Models page MUST list the models available from the configured providers, let the owner pick one model per run, and show the number of calls before running. It MUST show a comparison table of every benchmarked model, using each model's latest run, with that run's date.
- **FR-006a**: A run MUST continue in the background after it starts, independent of the page (the durable run engine used by room and research runs), and MUST record progress per check so the page can show it.
- **FR-007**: A run MUST benchmark one model and stop at a hard cap of 15 model calls. Runs are limited per owner by their own allowance (009 rate limits; default 3 runs per hour, set in an environment variable). Benchmark calls MUST NOT count against the chat reply limit. Pro models count the same as any other call; the estimate makes their cost visible. Past the allowance, the page says when the next run is possible.
- **FR-008**: Results MUST be stored per run (date, model, per-check results) and listed newest first. A change from the previous run of the same model MUST be marked.
- **FR-009**: The owner MUST be able to delete a run, and to set a model as the workspace default from its results, with a warning when it failed a core check.
- **FR-010**: The page MUST live in Settings as a Models section, next to the workspace default model and the providers, MUST be owner-only, accessible (constitution VIII), and usable at 360 px.

**The command**

- **FR-011**: A command MUST run the same suite for named models, using the same environment configuration as the app, and write a Markdown report.
- **FR-012**: The command MUST exit non-zero when a model fails a core check, and MUST NOT call any model when no key is configured.
- **FR-013**: The command MUST run only when started by hand, locally or as a manually started GitHub Action. No scheduled or pull-request runs (owner, 2026-11-25).

### Key Entities

- **Benchmark check**: a named task with a pass rule, in a category (core grounding, tools or structured output), and marked core or not.
- **Benchmark run**: one model's run of the suite, started by the owner from the Models page, with its date, model, call count and status (running, finished or incomplete). The command's runs aren't stored; they produce a report only.
- **Check result**: one model's outcome on one check in a run: pass, fail or error, time, reason and excerpt.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A run benchmarks one model on all eight checks in 15 calls or fewer, and its results appear in under one minute on typical providers. Comparing three models takes three runs, and their results appear side by side.
- **SC-002**: Every check has a test with a scripted model that passes, and one that fails for the documented reason. No check is untested.
- **SC-003**: A benchmark run makes no change to the owner's personas, memory, schedules, tools or outcomes. This is shown by tests.
- **SC-004**: A model that failed a core check can't become the default without an explicit confirmation naming the failed checks.
- **SC-005**: The command's report and the page show the same results for the same run inputs.

## Assumptions

- **Keys:** the suite uses the providers and keys already set up for the deployment (Ollama Cloud, the AI Gateway, OpenAI-compatible). It adds no new secret.
- **Pass rules:** they follow the comparison run on 2026-11-25 (#228), with tolerant matching (curly quotes, full-width brackets) so a model isn't failed on punctuation.
- **Calls:** a run makes about 10 calls (hard cap 15). Cost per call varies by provider and isn't shown in money.
- **Scope of checks:** a mini room run (two rounds to an outcome draft) is out of scope for now (owner, 2026-11-25). It can be added later as an optional, costlier check.
- **Where results are kept:** in the workspace's database, like other owner data, and included in deletion and export like other owner records.

## Out of Scope

- a mini room run check (later, optional);
- judging long-form writing quality or persona voice;
- automatic switching of the default model;
- showing cost in money;
- sharing benchmark results publicly;
- scheduled or per-pull-request benchmark runs in CI.
