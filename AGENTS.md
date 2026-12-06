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
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Image edits go through the `/api/generate` server route (multipart upload + SSE stream), not a server function — server functions can't carry uploads or image streams.
- Credit, rate and upload rules live in `src/lib/generation-rules.ts` and are tested in `src/test/generation-rules.test.ts` — one shared source for browser and server checks.
- Credits are deducted only after the result image is stored, via the server-only `consume_generation_credit` database function — users must never be charged for failed edits.
- Every route sets `staticData.sitemap` (true / false / "exclude-subtree"); `/sitemap.xml` is built from these decisions, so new public pages must opt in explicitly.
- Studio is text-to-image only; reject uploaded image inputs explicitly rather than silently discarding them, because the active provider has no reference-image input.
- Use the shared catalog prompt builder for server validation; unknown styles and empty custom prompts must be rejected before provider calls.
- Persist successful generations using the database's `succeeded` status and return `credits` in the SSE completion payload, matching the gallery and browser contract.
- Portrait framing is a centre crop of the provider's square output; Studio and gallery downloads share the export helper to avoid stretched faces or mismatched files.
