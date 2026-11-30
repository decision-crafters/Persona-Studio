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

## Password reset by email (not available yet)

Email reset is being built (spec 019) and is switched off in the code, so setting it up now
has no effect. When it's released, it will work like this. It's optional: a studio without it
works as it does today.

1. **Add Resend.** On Vercel, add the [Resend integration](https://vercel.com/marketplace/resend)
   to the project. It sets `RESEND_API_KEY`. Elsewhere, create a key in Resend and set it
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

Messages go only to the owner's stored address. Vercel previews never send email. Anyone who
can read your inbox could reset your password, so protect it.
