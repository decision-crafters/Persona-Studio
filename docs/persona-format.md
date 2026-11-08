# Persona file format

A persona file moves a persona's definition between Persona Studio deployments. It's a
JSON file, usually named `<name>.persona.json`, produced by **Export persona file** in the
persona editor and read by **Import persona file** when you create a persona.

## Example

All values below are made up.

```json
{
  "format": "persona-studio.persona",
  "formatVersion": 1,
  "exportedAt": "2026-11-08T00:00:00.000Z",
  "persona": {
    "name": "Wren",
    "identity": "Harbor archivist",
    "backstory": "Keeps the ferry logs for a small island town.",
    "values": ["Accuracy", "Care"],
    "voiceGuide": "Plain, warm, and brief.",
    "warmth": 80,
    "directness": 55,
    "boundaries": [
      "Never fabricate sources or citations.",
      "Always disclose uncertainty."
    ],
    "accent": "#91bce6",
    "avatarPreset": 3
  },
  "memories": ["Prefers tide tables to prose."]
}
```

## Fields

| Field                  | Type               | Limits                           | Notes                                                                                    |
| ---------------------- | ------------------ | -------------------------------- | ---------------------------------------------------------------------------------------- |
| `format`               | string             | must be `persona-studio.persona` | Identifies the file                                                                      |
| `formatVersion`        | integer            | ≥ 1                              | Files newer than this deployment understands are refused, with a message                 |
| `exportedAt`           | ISO 8601 date-time |                                  | Informational                                                                            |
| `persona.name`         | string             | 1–80 characters                  | Required                                                                                 |
| `persona.identity`     | string             | ≤ 140 characters                 | One-line description                                                                     |
| `persona.backstory`    | string             | ≤ 4000 characters                |                                                                                          |
| `persona.values`       | array of strings   | ≤ 12 items, each ≤ 80            |                                                                                          |
| `persona.voiceGuide`   | string             | ≤ 2000 characters                |                                                                                          |
| `persona.warmth`       | integer            | 0–100                            | Defaults to 75                                                                           |
| `persona.directness`   | integer            | 0–100                            | Defaults to 60                                                                           |
| `persona.boundaries`   | array of strings   | ≤ 20 items, each ≤ 300           | When empty or missing, the default hard boundaries apply                                 |
| `persona.accent`       | string             | `#rrggbb`                        | Optional; otherwise a new color is picked                                                |
| `persona.avatarPreset` | integer            | 0–63                             | Optional. An uploaded avatar image isn't exported (it lives in the deployment's storage) |
| `memories`             | array of strings   |                                  | Exported only when you tick "Include accepted memories". **Never imported**              |

## What's never in a persona file

- Credentials of any kind: tool-source header tokens, OAuth tokens, client secrets, or
  any encrypted value. Export is built from the fields above only, never by copying
  stored records.
- Tool sources. A re-imported persona starts with no tools; add them again in the Tools
  tab.
- Conversations, knowledge documents and versions.
- Proposed, rejected or deleted memories. Only accepted memories, and only on request.

## Importing

1. In **New persona**, choose **Import persona file**.
2. The review lists the fields that will be filled in and anything that won't be
   imported, with the reason: invalid values, unknown fields, memories and tool sources.
   Nothing is saved yet.
3. Choose **Create persona from this file**. The file is checked again on the server, and
   the new persona's first version is recorded as imported.

Memories found in a file are listed as not imported: nothing becomes one of a persona's
memories without you approving it. Files over 256 KB, files that aren't valid JSON, and
files without a usable name are refused.

## Versioning

`formatVersion` changes only when the format changes in a way older readers can't
handle. A deployment refuses files with a newer version than it understands, so update
Persona Studio before importing them.
