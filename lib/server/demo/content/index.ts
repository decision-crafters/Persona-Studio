/**
 * The demo persona's documents (016 R2): synthetic Markdown about the fictional product
 * "Lanternfly Notes", each labelled as an example (FR-003, C-13). Kept as strings so they
 * ship in the server bundle without reading files at runtime.
 */
export const DEMO_DOCUMENTS: { id: string; markdown: string }[] = [
  {
    id: "getting-started",
    markdown: `# Getting started with Lanternfly Notes

> Example documentation for a fictional product, written for the Persona Studio demo.

## Installing the app

Lanternfly Notes runs in the browser and as a desktop app for Windows, macOS and Linux. Download the desktop app from the Lanternfly website, or open the web app and sign in with an email address. The desktop app and the web app share the same notebooks once you sign in.

## Creating your first notebook

A notebook holds related notes, such as a class, a project or a trip. Press New notebook in the sidebar, give it a name, and choose a colour. You can create as many notebooks as you like on every plan.

## Writing a note

Press New note, or the N key, inside a notebook. Notes use Markdown: start a line with # for a heading, - for a list item, and wrap text in two asterisks to make it bold. The editor shows the formatting as you type.

## Keyboard shortcuts

The most used shortcuts are N for a new note, Ctrl+K (Cmd+K on macOS) to search, Ctrl+Shift+P to pin a note, and Ctrl+/ to see every shortcut. Shortcuts can be changed in Settings, Keyboard.

## Importing notes

You can import Markdown files, plain text files and exports from other notes apps. Choose Import in the File menu and pick a folder: each file becomes a note, and each subfolder becomes a notebook. Images in the folder are kept and linked from their notes.
`,
  },
  {
    id: "privacy-and-export",
    markdown: `# Privacy, security and export

> Example documentation for a fictional product, written for the Persona Studio demo.

## Encryption

Notes are encrypted in transit and at rest. Notebooks can also be locked with a separate passphrase: a locked notebook is encrypted on your device before it is synced, so Lanternfly can't read it. If you forget the passphrase, a locked notebook can't be recovered.

## Two-step sign-in

Turn on two-step sign-in in Settings, Account. After your password, you confirm each new sign-in with a code from an authenticator app. Keep the backup codes somewhere safe.

## Exporting your notes

Choose Export in the File menu to download every notebook as a folder of Markdown files, with attachments alongside. Exports work on every plan, and nothing is held back.

## Deleting your account

Deleting your account in Settings, Account removes your notes from Lanternfly's servers within 30 days. Export your notes first if you want to keep them.
`,
  },
  {
    id: "sharing-and-teams",
    markdown: `# Sharing and teams

> Example documentation for a fictional product, written for the Persona Studio demo.

## Sharing a note

Open a note's menu and choose Share. You can invite people by email to view or to edit, or create a link that anyone can view. Links can be turned off at any time, and the note stops being visible at once.

## Shared notebooks

A whole notebook can be shared in the same way. Everyone with access sees new notes as soon as they are added. People with view access can't change or delete notes.

## Team workspaces

On the Team plan, a workspace holds the team's shared notebooks. Admins add and remove members, and decide who can create notebooks. When a member leaves, their notes in shared notebooks stay with the team.

## Comments and mentions

Select text in a note and press Comment to start a thread. Type @ and a name to mention someone; they get a notification. Resolved comments are hidden but can be shown again.
`,
  },
  {
    id: "sync-and-offline",
    markdown: `# Sync and offline use

> Example documentation for a fictional product, written for the Persona Studio demo.

## How sync works

Every change is saved on your device first, then sent to Lanternfly's servers and on to your other devices. Sync usually takes a few seconds. A small cloud icon in the status bar shows when everything is up to date.

## Working offline

The desktop app works fully offline. You can create, edit and delete notes without a connection, and the changes sync the next time you are online. The web app needs a connection, except for notebooks you have marked Available offline.

## Sync conflicts

If the same note is changed on two devices while both are offline, Lanternfly keeps both versions. The newer one stays as the note, and the older one is saved as a copy with "(conflict)" in its title, so nothing is lost. You can compare the two and delete the copy.

## Storage limits

The Free plan includes 1 GB of storage for notes and attachments. The Plus plan includes 50 GB, and the Team plan includes 200 GB per member. Text notes are small: 1 GB holds roughly a million pages of text, so attachments use most of the space.

## Version history

Each note keeps its earlier versions for 30 days on the Free plan and for one year on Plus and Team. Open a note's menu and choose Version history to see or restore an earlier version.
`,
  },
];
