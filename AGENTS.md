<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- AI calls go through `@lovable.dev/ai-gateway` in server code only (`src/lib/analysis.server.ts`, `src/routes/api/chat.ts`), always streamed. Why: buffered calls can outlast the request timeout and the key must stay on the server.
- Chat streams from the server route `/api/chat` as NDJSON lines (`delta`, `error`, `done`); it verifies the bearer token itself via `src/lib/request-auth.server.ts`. Why: server functions cannot return streams.
- Document reads and writes (resumes, job_postings, chat_messages) use the browser client under RLS; query definitions live in `src/lib/workspace-queries.ts`. Why: every row is owner-only, so no server hop is needed.
- File text is extracted in the browser (`src/lib/extract-text.ts`, dynamic imports of pdfjs-dist and mammoth). Why: those libraries are browser-only and too heavy for the Worker runtime.
- Job numbers are `job_postings.position` and never reused or renumbered; questions map "Job #N" through `src/lib/job-reference.ts` (tested). Why: numbers people refer to must stay stable.
- Document length limits live in `src/lib/limits.ts` and are shared by the UI notice and the prompts. Why: one source for what the model actually sees.
- Signed-in pages live under `src/routes/_authenticated/` (client-rendered gate); `/auth` and `/reset-password` are public.
- Workspace logo uses a CDN asset pointer; the browser-tab icon is a small square file in public referenced by the root head. Why: logos stay out of repository binaries while browsers can fetch a conventional icon.
