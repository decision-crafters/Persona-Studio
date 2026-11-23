# HTTP routes: Book Writing (008)

All routes require an owner session (`requireOwner` / the same guard as `/api/artifacts/*`). Every handler filters by `ownerId` first (BW6).

## `GET /api/books/[bookId]/export`

Returns the current manuscript as one Markdown file (FR-010, PQ10).

- **Auth**: owner session. 404 if the book is not this owner's (do not reveal existence to another user beyond a generic 404).
- **Body**: `text/markdown; charset=utf-8` assembled by `lib/books/export.ts`:
  - `# {title}`
  - optional audience note as a blockquote
  - `## {chapter title}` for every outlined chapter, in position order, followed by the current accepted artifact text, or `_(not yet written)_` if `artifact_id` is null
  - for `kind = 'nonfiction'`, a trailing `## Sources` list of unique cited sources across accepted chapters (title, link when present). A citation whose material was later removed is listed and marked removed.
- **Headers**:
  - `Content-Disposition: attachment; filename="{safe-slug-title}.md"`
  - `X-Content-Type-Options: nosniff`
  - `Cache-Control: private, no-store`
- **No model call.** Not a public URL.

There is no upload route in v1. Chapter text enters through accepted proposals or the owner's in-app edit (011).
