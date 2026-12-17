# Getting back into your studio

Each deployment has one owner. If you forgot the owner's password, use the command below to
set a new one. You keep everything in your studio.

> **Don't delete the owner account to repeat first-run setup.** Deleting the owner also
> deletes the personas, conversations and everything else that belongs to them.

## Reset the password with the command

You need access to the deployment's database, and Node.js 24 with pnpm.

1. Get the database's connection string. For a studio on Vercel: open the project, then
   **Storage**, your Neon database, **Open in Neon**, **Connect**. Choose the **production**
   branch and copy the whole string, including its password.
2. In a clone of this repository, in a terminal:

   ```bash
   pnpm install
   pnpm owner:reset-password
   ```

3. Paste the connection string (it isn't shown). Check that the database and the owner's
   email it prints are yours, type the email to confirm, then enter the new password twice.
   Passwords are 10 to 128 characters.
4. Sign in with the new password, then clear your clipboard.

The command signs out every session. It takes no arguments and reads no environment
variables, so it can't act on the wrong database by accident. The connection string and the
password are never printed or saved. Press Ctrl-C to stop; nothing changes until you've
entered the password the second time.

| Exit code | Meaning                                                               |
| --------- | --------------------------------------------------------------------- |
| `0`       | The password changed.                                                 |
| `1`       | Nothing changed, or the change couldn't be confirmed (it says which). |
| `2`       | Not run in a terminal, so typing couldn't be hidden.                  |

If it couldn't be confirmed, try signing in with the new password before running it again.
Sign-in allows 10 attempts per 5 minutes.

It connects with Neon's driver, like the app, so it needs a Neon database.

## Change the password while signed in

Open **Settings → Account**, enter your current password and a new one. Your other sessions
are signed out; this one stays. You can try 5 times in 15 minutes.

## Password reset by email

Email reset is optional: a studio without it works as before, and the command above always
works. To turn it on:

1. **Add Resend.** If you have a domain, on Vercel you can add the
   [Resend integration](https://vercel.com/marketplace/resend) to the project: it asks for
   the domain at install and sets `RESEND_API_KEY`. Without a domain, or off Vercel, create
   an account and a key at [resend.com](https://resend.com) and set `RESEND_API_KEY`
   yourself. Only whoever deploys handles the key: the studio never asks for it or shows it.
2. **Use an https address.** On Vercel it's the production address. Elsewhere, set
   `BETTER_AUTH_URL`. Email never works over plain http, including on localhost.
3. **Choose a sender.** Without `ACCOUNT_EMAIL_FROM`, Resend's shared sender is used. It
   [delivers only to your Resend account's own address](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)
   and is meant for testing, so that address must match the one you sign in with. For
   dependable delivery, verify a domain in Resend and set `ACCOUNT_EMAIL_FROM` to an address
   on it.
4. **Leave click tracking off** for that domain. It rewrites links through a tracking host,
   which would see your reset link. It's [off by default](https://resend.com/docs/dashboard/domains/tracking).
5. **Redeploy**, then send yourself a test message from **Settings → Account**.

**If someone else may have had access**, changing the password isn't enough: it signs them out, but tool connections, schedules and anything else they set up stay. Check each persona's **Tools** and **Schedules** tabs and disconnect what you don't recognise.

Messages go only to the owner's stored address. Vercel previews never send email. Anyone who
can read your inbox could reset your password, so protect it.

When it's on, **Forgot your password?** appears on the sign-in page. Enter the owner's email,
open the link within 30 minutes and choose a new password. The link works once, and a newer
one replaces it. The page says the same thing whichever address you enter. Resetting signs out every session and sends you a notice. At most 3 messages an hour and 10 a day are sent;
if you reach that, or someone else does on purpose, use the command above.

Behind your own proxy, set `ACCOUNT_TRUST_FORWARDED_FOR=1` only if the proxy sets
`X-Forwarded-For` itself. Otherwise all visitors share one limit: one of them can use up the 5 requests an hour for everyone, you included. The command above still works.

### If the reset form is flooded

Each visitor can ask 5 times an hour, and the whole studio answers at most 200 requests an
hour. Past their own 5, a visitor sees "Too many attempts. Try again in an hour." Past the
studio's 200, a request gets the same answer as always, but no message is sent.
A request over a limit is turned away before it waits for anything, and one that has to wait
gives up after 2 seconds, so a flood can't tie up the rest of your studio. But a flood from
many addresses can use up the studio's 200 for an hour, and your own request in that hour
sends nothing. **If no message arrives, use the command above.** It doesn't go through the
form or its limits.

**Optional extra on Vercel:** add a
[rate limit rule](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) in the
project's **Firewall** for `POST /api/account/reset-request`, for example 10 requests a
minute per IP. That turns a flood away before it reaches the studio at all. What a plan
offers varies, and the studio's own limits apply either way.
