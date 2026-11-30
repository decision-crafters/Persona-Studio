# Feature Specification: Owner account recovery

**Feature Branch**: `docs/019-owner-account-recovery`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Let the owner reset a forgotten password from the website, using Resend. It may already align with an email item on the roadmap (R15)."

## Context

A deployment has one owner (001 FR-029). An owner who forgets their password has no way back in through the product: sign-in says there is no email reset and that the person who deployed the studio can help, but that is usually the same person. Deleting the account to repeat setup could destroy the studio's data. On 2026-11-29 the owner was locked out of a deployed studio this way.

Roadmap stage R15 (email notifications, proposed) covers email that runs and personas cause. It authorizes no sending. Password reset is a narrower need: one fixed message, to one stored address, caused only by a person using the sign-in page. This spec covers that message only. Everything else in R15, and Q16, stays open.

## Clarifications

### Session 2026-11-29

- Q: Which way should the website let the owner recover a forgotten password? → A: By email, with Resend as the provider (owner). Recovery codes and a reset secret set in the hosting project were considered and are not included.

- Q: Must email work on localhost or over plain http? → A: No. https only, with no localhost exception (owner).
- Q: Are the plan's four residual risks, the 30-minute expiry and the message limits (3 reset messages an hour and 10 a day; 3 test messages an hour) accepted? → A: Yes (owner). This doesn't replace the recorded review in FR-023.
- Q: In what order are the pull requests built? → A: PR1, then PR5 (the recovery command), then PR2, PR3, PR4 and PR6 (owner).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Reset a forgotten password by email (Priority: P1)

An owner who can't sign in chooses **Forgot password?**, enters an email address, and is told that a link is on its way if the address belongs to the owner. They open the link from their inbox, choose a new password, and sign in with it.

**Why this priority**: it is the whole need. Without it a forgotten password locks the owner out of their own data.

**Independent Test**: on a deployment with email set up, request a reset for the owner's address, follow the received link, set a new password, and sign in. The old password is refused and all earlier sessions have ended.

**Acceptance Scenarios**:

1. **Given** email is set up and an owner exists, **When** a visitor requests a reset for the owner's address, **Then** one message with a reset link goes to the stored owner address.
2. **Given** the same, **When** a visitor requests a reset for any other address, **Then** nothing is sent and the visitor sees exactly the same response.
3. **Given** a valid link, **When** the owner sets an acceptable new password, **Then** it replaces the old one, every session ends, and the owner is asked to sign in.
4. **Given** a link that has expired, been used or been superseded, **When** someone submits a new password with it, **Then** nothing changes and the page offers to request a new link.
5. **Given** a valid link, **When** a mail scanner or preview opens it without submitting the form, **Then** the link still works for the owner.
6. **Given** a new password that breaks the password rules, **When** it is submitted, **Then** the page explains the rule and the link still works.

---

### User Story 2 - Set up email, or leave it off (Priority: P1)

Email is optional. The owner adds Resend to the hosting project, and the reset option appears. A deployment without it works as before and says honestly that email reset is not set up, with a link to the recovery guide. The signed-in owner can send a test message to confirm that delivery works before they need it.

**Why this priority**: a reset that silently fails to deliver is discovered only when the owner is locked out. Deploying must also stay possible with no email account (constitution II).

**Independent Test**: without email set up, sign-in shows no reset form and links to the guide, and everything else works. With it, Settings shows that email is set up and a test message arrives.

**Acceptance Scenarios**:

1. **Given** no email key, **When** a visitor opens sign-in, **Then** there is no reset form, and the text links to the recovery guide.
2. **Given** email is set up, **When** the signed-in owner sends a test message, **Then** it goes only to the stored owner address, and the page reports whether the provider accepted it, without showing the provider's raw error.
3. **Given** the provider's shared sender is in use, **When** the owner reads Settings or the guide, **Then** they learn that it delivers only to the provider account's own address, is meant for testing, and that a verified domain is the dependable choice.

---

### User Story 3 - Change the password while signed in (Priority: P2)

The signed-in owner opens the Account section of Settings, enters the current password and a new one, and the password changes. Other sessions end; the current one continues.

**Why this priority**: routine changes shouldn't need a reset email. It isn't needed to recover access.

**Independent Test**: with two signed-in browsers, change the password in one. It stays signed in, the other is signed out, and only the new password signs in.

**Acceptance Scenarios**:

1. **Given** the correct current password, **When** the owner sets an acceptable new one, **Then** it changes and every other session ends.
2. **Given** a wrong current password, **When** the owner submits, **Then** nothing changes and the page says so.

---

### User Story 4 - Recover without email (Priority: P3)

A deployer with no working email runs one documented command on their own computer, gives it access to the deployment's database, confirms the owner's address, and sets a new password.

**Why this priority**: it covers deployments without email, an owner who lost their inbox, and a shared sender that doesn't reach the owner. It is separable from the other stories.

**Independent Test**: run the command against a test database that has an owner. The new password signs in, the old one is refused, all sessions end, and no secret appears in the output.

**Acceptance Scenarios**:

1. **Given** database access and a matching confirmation, **When** the deployer enters a new password twice, **Then** the owner's password changes, every session ends, and no other studio data changes.
2. **Given** no owner, a wrong confirmation, an unacceptable password or a mismatch, **When** the command runs, **Then** nothing changes and it says why.

### Edge Cases

- Two submissions use the same link at the same moment: exactly one succeeds.
- A second reset is requested while a link is outstanding: only the newest link works.
- The password changes by any route while a link is outstanding: the link stops working.
- The provider is down, rejects the message or is over its quota: the visitor sees the usual response; a redacted error is logged.
- Someone floods the form, from one address or many: the owner's inbox is protected by limits, and normal sign-in still works.
- The request carries a forged host or return address: the link still points to the configured site.
- The deployment has no configured site address, or it isn't https (including localhost): email is unavailable, and the recovery guide applies.
- Setup isn't complete: there is no owner, so no reset.
- A preview deployment shares the production database: it does not offer reset or send email.
- The owner's stored address is wrong or no longer theirs: email can't help; the guide points to the command.

## Requirements _(mandatory)_

### Functional Requirements

**Reset by email**

- **FR-001**: Sign-in MUST offer "Forgot password?" when email is set up, an owner exists and the configured site address is https.
- **FR-002**: A reset message MUST go only to the owner address stored at setup. No input may supply or change the recipient.
- **FR-003**: The response to a reset request MUST NOT reveal, in content, status or observable timing, whether the address matched, whether a message was sent, or whether a per-owner limit applied.
- **FR-004**: A link MUST expire 30 minutes after the request, work at most once (including under concurrent use), and stop working when a newer link is issued or the password changes.
- **FR-005**: Opening a link MUST NOT use it up. Only submitting an acceptable new password does.
- **FR-006**: No message may be sent unless the configured site address is https; localhost is not an exception. Links MUST be built from that address, never from request data, and MUST NOT redirect to another site.
- **FR-007**: Reset tokens MUST be unpredictable and stored only in a form that can't be used to reset the password if the database is read. They, passwords and the provider key MUST NOT appear in logs, exports, model messages or requests to third parties, except the link inside the message itself. The reset page MUST NOT pass its address to other sites.
- **FR-008**: A successful reset MUST end every session, MUST NOT sign anyone in, and MUST be atomic: the password change, the link's use and the ending of sessions all happen or none does.
- **FR-009**: Reset requests and submissions MUST be limited per client address, and reset messages MUST be limited to 3 per hour and 10 per day for the deployment, counted so that limits hold across server instances. Reaching them MUST NOT block sign-in.
- **FR-010**: After any password change by this feature's website routes, a notice with no link MUST be sent to the owner when email is set up. Failure to send it MUST NOT undo the change.

**Sending boundary**

- **FR-011**: The only messages this feature sends are the reset link, the password-changed notice and the owner's test message. Each has fixed text with no persona, conversation, knowledge or tool content.
- **FR-012**: Sending MUST NOT be reachable from model output, tools, personas, rooms, runs, schedules or imports, and MUST NOT be offered as a general send capability. R15 and Q16 govern any other email.
- **FR-013**: Outbound requests to the provider MUST go through the 009 outbound guard.

**Setup**

- **FR-014**: Email MUST be optional. Without it the deploy flow, its required values and all other features stay unchanged, and sign-in links to the recovery guide.
- **FR-015**: The provider is Resend, using the key its hosting integration supplies, with an optional sender address. No key may be entered or stored through the studio's pages.
- **FR-016**: The signed-in owner MUST be able to see whether email is set up and send a test message, at most 3 an hour, counted separately from reset messages.
- **FR-017**: Preview deployments MUST NOT offer reset or send messages.

**Change password, and recovery without email**

- **FR-018**: The signed-in owner MUST be able to change the password by giving the current one; attempts MUST be limited, and every other session ends.
- **FR-019**: Every route MUST apply the same password rules as setup.
- **FR-020**: A documented command MUST let someone with database access reset the owner's password after confirming the owner's address. Secrets are entered hidden, never as arguments, and never printed or saved. All sessions end.
- **FR-021**: The recovery guide MUST cover the Resend setup, the shared sender's limits, the command, and a warning not to delete the owner account to repeat setup.

**Quality**

- **FR-022**: All new pages and forms MUST be operable by keyboard, announce their results, and meet the project's accessibility checks.
- **FR-023**: Threat-model rows with removal checks MUST be closed for at least: account discovery, token guessing, reuse and races, token leakage, forged link origin, inbox flooding, sending reached from a model or tool, provider key exposure, surviving sessions, and preview misuse. The owner's recorded review is required before the feature is released.

### Key Entities

- **Reset request**: an unused right to set a new owner password. It has an expiry and a protected token; at most one is usable at a time. It holds no password.
- **Send allowance**: counts of recent messages by kind, used to enforce the limits. It holds no message content.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: With email set up, an owner who forgot their password is signed in again within 5 minutes of choosing "Forgot password?", measured once on a live deployment, excluding mail delays outside the studio's control.
- **SC-002**: In tests, 100% of expired, used, superseded and concurrent second uses of a link are refused with no change.
- **SC-003**: In tests, responses for matching and non-matching addresses are identical, and the response never waits on sending.
- **SC-004**: In tests, no more than 3 reset messages an hour and 10 a day leave a deployment, whatever the number of requests or client addresses.
- **SC-005**: A deployment with no email set up needs no additional values and passes all existing checks.
- **SC-006**: Every threat row in FR-023 has a passing test that fails when its control is removed.

## Assumptions

- Control of the owner's inbox is accepted as proof of ownership. Whoever controls it can take over the studio. Two-factor sign-in is out of scope.
- The owner holds the Resend account and key. One owner's use fits its free plan, so no spending is expected. No new package is needed.
- The 30-minute expiry and the limits in FR-009 and FR-016 are defaults the owner may change when reviewing this spec.
- Changing the owner's email address is out of scope.
- Run, room and persona notifications, other recipients, other providers and recovery codes are out of scope.
- Delivery can be slow or fall into spam. The response tells the visitor to check there.
- Depends on 001 (owner sign-in) and 009 (rate limits, outbound guard, threat model).
