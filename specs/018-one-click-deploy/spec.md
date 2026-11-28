# Feature Specification: One-click deploy

**Feature Branch**: `spec/018-one-click-deploy`

**Created**: 2026-11-28

**Status**: Draft

**Input**: User description: "One-click Deploy with Vercel (R12, 001 T115, SC-011): the README and landing-page Deploy button provisions a Neon Postgres database (Marketplace stores integrationSlug neon, productSlug neon) and a private Vercel Blob store, prompts for OLLAMA_API_KEY, BETTER_AUTH_SECRET, APP_ENCRYPTION_KEY and OWNER_EMAIL with a description and a link to a deploy-guide section, and a timed deploy from import to a first cited answer under 15 minutes is recorded. No separate Neon account; open questions: Blob webhook key from a button-created store, Hobby vs Pro plan."

## Context

The repository is about to become public (R12). Its **Deploy with Vercel** button copies the code into a new project, and nothing more. Someone who clicks it still has to create a Postgres database, create and connect a private file store, find out which secrets to add, and add them. Today's owner hit this question when setting up the new repository: "why do I need to create a Neon account?" A visitor would hit it too, with less context.

R12 has always included a one-click deploy (001 task T115, moved to R12 on 2026-11-08) and a measured promise (SC-011): a new self-hoster goes from the deploy button to a first cited answer in under 15 minutes, providing only a model provider key, a database, file storage and an owner sign-in secret. This spec delivers both.

Vercel's Deploy Button supports this:

- creating a private Blob store and a Marketplace database during the import;
- asking for the required environment variables;
- showing a short description and a link to explain them.

Neon's own Vercel template uses the Neon Marketplace product this way.

## Clarifications

### Session 2026-11-28

- Q: Should this release make the app deployable on Vercel's free Hobby plan, or is stating that a Pro plan is required enough? → A: State that Pro is required (option A, the recommended default; the owner moved on to `/speckit-plan` without choosing, so this can still change). The timed deploy notes what happens on Hobby.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Deploy your own studio in one flow (Priority: P1)

A developer finds the public repository and clicks **Deploy with Vercel**. One flow, inside Vercel:

1. clones the repository into their Git account;
2. creates a Postgres database and a private file store for the project, without a separate database account;
3. asks for the few values only they can provide, explaining each one;
4. builds and deploys.

They open the new site, create the owner account, add a model and a document to a persona, ask a question, and get a cited answer.

**Why this priority**: it is the whole point of the button. Without it, the public repository's first promise fails at the first step.

**Independent Test**: from a Vercel account with no existing project, click the button in the README. Complete the flow, entering only the requested values. The deployment succeeds, the site loads, first-run setup works, and a question about an uploaded document gets a cited answer.

**Acceptance Scenarios**:

1. **Given** the public repository, **When** a visitor clicks the Deploy button, **Then** the Vercel flow offers to create a Postgres database and a private file store for the project, with no step that sends them to sign up elsewhere.
2. **Given** the flow, **When** it reaches environment variables, **Then** it asks for exactly the values the visitor must supply (a model provider key, two app secrets and the owner's email), shows a one-line description, and links to the guide section that explains each value and how to make the secrets.
3. **Given** the values are entered, **When** the deployment finishes, **Then** the site loads, the database schema is in place, and first-run setup accepts only the email given as the owner's.
4. **Given** the owner signs in, **When** they upload a document to a persona and ask about it, **Then** the upload works without any extra storage step and the answer cites the document.

---

### User Story 2 - Know what you need before you click (Priority: P2)

Before clicking, a visitor can read, in a short section of the deploy guide, what the deploy will create and what it will ask for:

- the Vercel plan it needs;
- a model provider key and where to get one;
- the two app secrets, each made with one command;
- the owner's email.

**Why this priority**: a failed or half-finished deploy, such as an unsupported plan or a missing key, is worse than not starting. Clear prerequisites keep the 15-minute promise honest.

**Independent Test**: a reader who has never seen the project can list, from the guide section alone, everything the deploy will ask for and which Vercel plan it needs.

**Acceptance Scenarios**:

1. **Given** the README's deploy section, **When** a visitor reads it, **Then** it states what the button creates (a database and a private file store), what it asks for, and which Vercel plan is required. It links to the detailed guide.
2. **Given** the guide section, **When** a visitor needs the two app secrets, **Then** it gives a one-line command for each and explains, in a sentence each, what they protect.
3. **Given** the button's environment-variable step, **When** the visitor follows its link, **Then** they land on that guide section, not a top-level page.

---

### User Story 3 - The promise is measured (Priority: P2)

The owner times a real deploy from the button to a first cited answer and records it, with what was entered and any manual step that was needed.

**Why this priority**: SC-011 is a release check (R12). It has been moved twice and is still open; a recorded timing closes it, or shows what still blocks it.

**Independent Test**: the deploy record lists the start and end times, the steps taken, and the result against the 15-minute target.

**Acceptance Scenarios**:

1. **Given** the button and guide are published, **When** the owner (or someone under the owner's eye) deploys from the button into a Vercel account and asks a first question of an uploaded document, **Then** the elapsed time, the steps and any manual fix are recorded under R12's checklist.
2. **Given** a step needed a manual fix, **When** the record is written, **Then** the guide is updated to cover it, and the record says whether the 15-minute target was still met.

---

### Edge Cases

- **The created file store lacks the upload webhook key.** If a store created by the button doesn't connect the key the app needs for uploads, uploads stop with the app's existing setup message. The guide must name the one manual step that fixes it, and the timed deploy must find out which case applies.
- **A visitor on an unsupported plan.** If the app can't run on the visitor's Vercel plan, the guide says so before the button. The deploy must not leave them with a half-working site and no explanation.
- **A visitor's account already has a database or Blob store they'd rather reuse.** The flow may offer to connect an existing one; the guide notes that a fresh one is recommended for a new studio.
- **A visitor enters a malformed secret** (for example, an encryption key of the wrong length). The app's existing start-up checks reject it with a clear message, and the guide's commands produce valid values.
- **No owner email entered, or someone else reaches setup first.** The owner email is required in the flow, so on a public URL only that person can complete setup.
- **Database schema on first deploy.** The first deployment must leave the database ready, with no command to run by hand.
- **Someone forks instead of using the button.** Importing the repository from the Vercel dashboard still works, with the manual steps documented as today.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The README's Deploy button, and the landing page's Deploy button (016, shown once the public repository address is set), MUST start a Vercel deploy that creates, for the new project:
  - a Postgres database from the Neon Marketplace integration;
  - a private Vercel Blob store.
- **FR-002**: The Deploy flow MUST ask for exactly these values, none of them prefilled:
  - the model provider key (`OLLAMA_API_KEY`);
  - the session signing secret (`BETTER_AUTH_SECRET`);
  - the encryption key (`APP_ENCRYPTION_KEY`);
  - the owner's email (`OWNER_EMAIL`).
- **FR-003**: The Deploy flow MUST show a one-line description of those values and link to a specific deploy-guide section, not a top-level page.
- **FR-004**: The deploy guide MUST have a section for the button that states:
  - what it creates;
  - what it asks for, with where to get a model provider key and a one-line command for each app secret;
  - the Vercel plan required;
  - any remaining manual step, with how to do it.
- **FR-005**: The README's deploy section MUST summarise FR-004 in a few lines and link to it. Instructions that the button now makes unnecessary MUST be removed or marked as needed only for a manual import.
- **FR-006**: A deployment made from the button MUST be usable without further setup. If the timed deploy shows a step can't be automated, the guide MUST name it (FR-004):
  - the site loads;
  - the database schema is applied;
  - first-run setup is limited to the owner's email;
  - uploads work;
  - the chat answers with the default model.
- **FR-007**: The button MUST NOT pass any secret or credential in its URL. It MUST NOT prefill any of the values in FR-002.
- **FR-008**: The button MUST work only once the repository is public. Before then, the README says so, as it does today.
- **FR-009**: A timed deploy from the button to a first cited answer MUST be recorded under R12's release checklist, with times, steps and result (SC-011).
- **FR-010**: The guide and the README MUST state, before the button, that the app needs a Vercel **Pro** plan. The timed deploy records what happens on Hobby, so a later decision to support Hobby has evidence. Supporting Hobby is out of scope for this release (Q1, option A).

### Key Entities

- **Deploy button link**: the address behind the button. It names the public repository, the default project and repository names, the stores to create and the values to ask for. It contains no secret.
- **Deploy guide section**: the page the button links to, with the prerequisites, the commands for the secrets, the plan requirement and any manual step.
- **Deploy record**: the timed check (SC-011) in R12's release checklist: start and end times, steps, values asked for (names only), manual fixes, result.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A new self-hoster goes from clicking the Deploy button to a first cited answer in under 15 minutes, measured once on a real deploy and recorded (R12 SC-011).
- **SC-002**: The deploy asks for at most 4 values, and the visitor never leaves the Vercel flow to create a database or file store.
- **SC-003**: Using only the README and the linked guide section, a reader can list everything the deploy creates and asks for before clicking.
- **SC-004**: 0 secrets or credentials appear in the button's address, the README or the guide.
- **SC-005**: After the deploy, uploading a document works the first time, or the guide names the single step that makes it work.

## Assumptions

- **Public repository:** the repository is public before the timed deploy (R12 gate 3). The button can't clone a private repository.
- **Neon from Vercel:** the Neon Marketplace product (`neon`/`neon`) creates the database within the visitor's Vercel account, so no separate Neon sign-up is needed. It injects the database variables the app already reads (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, or their `POSTGRES_*` aliases).
- **Private Blob store:** the app authenticates with Vercel OIDC on Vercel. Whether a button-created store also connects the upload webhook key is checked by the timed deploy (Edge Cases).
- **Model provider:** Ollama Cloud is the default provider (constitution VI), so its key is the one model key asked for. Other providers stay optional and are documented, not prompted.
- **App secrets:** the two app secrets are generated by the visitor with documented one-line commands. Having the app generate them on first run is out of scope (a change to secret handling would need its own review).
- **Database schema:** the app's build applies migrations, as it does for the owner's deployment today; the timed deploy confirms this on a fresh database.
- **Optional extras:** embeddings, scheduled runs, tool OAuth apps and the public demo stay optional, off or documented, as today. The button doesn't ask for them.

## Out of Scope

- Making the repository public (R12 gate 3, the owner).
- Submitting the project to the Vercel templates gallery (R12 "after release").
- One-click deploys to other hosts.
- Making the app run on Vercel's Hobby plan (FR-010).
- Changing how the app generates, stores or rotates secrets.
- Prompting for optional providers or features.
