# Security policy

## Reporting a vulnerability

Please report security problems **privately**. Don't open a public issue, discussion or pull
request for a vulnerability.

Use GitHub's private vulnerability reporting: on this repository, open the **Security** tab
and choose **Report a vulnerability**. Only the maintainers can see the report.

Please include:

- what an attacker can do, and what they need first (for example, a signed-in owner session,
  control of a tool-source server, or a crafted document);
- the affected version or commit;
- steps to reproduce, or a proof of concept;
- any logs or screenshots, with secrets, tokens and personal data removed.

## What to expect

- A first response within **7 days**.
- We'll confirm the problem, agree a fix and a disclosure date with you, and credit you in
  the release notes unless you'd rather not be named.

## Supported versions

Only the latest release receives security fixes.

## Scope

Persona Studio is a single-owner app that people deploy themselves. The threat model it's
built against, and the test that covers each risk, are in
[`specs/009-security-hardening/threat-model.md`](specs/009-security-hardening/threat-model.md).
Reports about the hosting platform itself (Vercel, Neon, model providers) belong with those
providers.

Account recovery is in scope: the password reset by email, its limits and the recovery
command (spec 019, threat rows AC1–AC10). The email reset sends only to the owner's stored
address, only from an https site, and never from a Vercel preview. If you think a reset link
or token can leak, or the form can be used to find out the owner's address, please report
it privately as above. If you can't sign in to your own studio, that's not a security
report: see [Getting back into your studio](docs/account-recovery.md).
