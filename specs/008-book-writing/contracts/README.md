# Contracts: Book Writing (008)

- [book-types.ts](./book-types.ts): client-safe DTOs and chat/UI data-part shapes (copied to `lib/books/types.ts` and merged into `lib/chat/types.ts` during implementation).
- [server-actions.md](./server-actions.md): `'use server'` actions in `lib/server/actions/books.ts` (all wrapped in `withOwner()`, returning `ActionResult<T>`), plus the internal proposal tools.
- [http-routes.md](./http-routes.md): owner-authenticated Markdown export at `GET /api/books/[bookId]/export`.
- [draft-workflow.md](./draft-workflow.md): the `book_draft` run on the 007/003 Workflow engine.
