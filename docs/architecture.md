# Architecture

Next.js 15 (App Router, React 19, TypeScript, Tailwind v4). Server code lives in `src/lib` and is guarded with `server-only`. UI is in `src/app` and `src/components`.

## Data

`src/lib/db` defines a `Store` interface with two implementations:

- `JsonStore` writes `.data/db.json` (demo and tests).
- `SupabaseStore` uses one table per collection (`id`, `doc jsonb`, timestamps) with expression indexes on filtered fields. See `supabase/migrations`.

Files (photos, cut-outs, renders, templates) go through `src/lib/storage`: local disk or a private Supabase Storage bucket. Assets are served by `/api/assets/[id]` after an auth check; Meta fetches renders through short-lived HMAC-signed URLs at `/api/public/renders/[id]`.

Collections: brands, company, products, assets, posts, post_versions, campaigns, conversations, agent_runs, jobs, audit_events, feedback_events, import_runs, creative_preferences. Types are in `src/lib/types.ts`.

## Agents

`src/lib/agents/pipeline.ts` runs a fixed, coordinated sequence, with no open-ended loops:

1. **Strategist** plans N posts (count, angles, audiences, content types) from the brief and confirmed product facts.
2. **Copywriter** writes on-graphic copy and platform captions per post.
3. **Creative director** picks style, layout, product scale and background treatment.
4. **Graphic designer** composes layered designs for each format and renders PNGs.
5. **QA** checks claims against facts, contrast, clipping, bounds, placeholder images, resolution, caption and hashtag limits, British spelling and sensitive tone.
6. **Reviser** turns a change request into typed operations (scale product, set background, rewrite copy, swap product, variations…) and applies them to the existing design where possible.
7. **Publisher** (simulated or Meta).

Every agent call is recorded in `agent_runs` with provider, simulated flag, input, output, token usage and cost. Claude calls use structured outputs validated by Zod schemas (`src/lib/agents/schemas.ts`). Long work runs after the response via `after()`, tracked in `jobs`, and the studio polls `/api/conversations/[id]`.

## Design engine

`src/lib/design`:

- `compose.ts` builds a `DesignDoc` (shape, image and text layers with semantic roles) from copy, products, brand palette, style and layout. Eight layouts adapt to landscape, square, portrait and Story (with safe zones), so nothing is stretched between formats.
- `render-svg.ts` turns a document into SVG. The same code renders the editor preview in the browser and the export on the server.
- `render-png.ts` embeds assets and fonts and rasterises with resvg; JPEG via sharp.
- Text is measured with opentype.js on the same TTF files in both places, so line breaks match.

Product images are `ImageLayer`s with `preserveAspect: true` and `fit: contain`. Cut-outs come from `src/lib/ai/background` and only when the background is plain; otherwise the original photo is used.

## Workflow

`src/lib/workflow/lifecycle.ts`: draft → generating → ready_for_review → changes_requested / approved → scheduled → published (or failed / archived). Each version stores a SHA-256 content hash. Approval and scheduling point at a version id; `createVersion` clears approval and schedule and writes `approval.invalidated` to the audit log. `publishPost` re-checks that the approved version is current and its hash is unchanged, and uses `postId:versionId:platform` as the idempotency key.

## Auth and roles

Demo mode uses one local admin. With Supabase, `src/middleware.ts` refreshes sessions and redirects to `/login`, and roles come from `profiles.role`: admin, marketer, reviewer, viewer (see `src/lib/auth.ts`). Every API route calls `requireUser(permission)`.

## Rate limiting and cost

An in-memory per-user limiter guards generation and imports (swap for Redis or Upstash when running more than one instance). Token usage and cost are summed on Overview and Analytics.
