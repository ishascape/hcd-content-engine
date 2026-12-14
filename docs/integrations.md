# API and integrations

All keys are server-side environment variables (`.env.example`). Each integration falls back to a labelled demo mode.

## Claude (strategy, copy, creative direction, revisions, photo tagging)

- `ANTHROPIC_API_KEY`, optional `ANTHROPIC_MODEL` (default `claude-opus-5-5`) and `ANTHROPIC_EFFORT` (default `medium`).
- Uses `client.beta.messages.parse` with Zod structured outputs, so every agent response is schema-validated. Refusal and max-token stop reasons are handled; refusals fall back to the server-side default fallback model.
- Cost is estimated per call at $4 / $20 per million input / output tokens and stored on the agent run.
- The rule-based claim guard and QA always run after Claude, so a model mistake cannot add an unapproved claim without being flagged as a blocker.

## Background images

- `IMAGE_PROVIDER=openai` with `OPENAI_API_KEY` generates abstract backgrounds only. The prompt forbids products, packaging, text and logos, and the real product photo is composited on top. Default is `procedural` (no external call).
- This provider has been written against the public Images API but not yet run against a live key.

## Background removal

- Default `local`: removes plain, light, even backgrounds with a border flood fill and soft edge. Busy backgrounds are left untouched and the original photo is used.
- `BG_REMOVAL_PROVIDER=removebg` with `REMOVE_BG_API_KEY` uses remove.bg. Neither method alters the product itself.

## Meta (Facebook Page and Instagram)

The live publisher follows the documented endpoints but has not yet been run against a real Page or account; treat the first live run as a test.

Publishing is **simulated** unless all of these are set: `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID` and `META_LIVE_PUBLISHING=true`. Tests never set the last one.

What the live publisher does (`src/lib/publishing/index.ts`):

- **Facebook**: `POST /{page-id}/photos` with `url` and `caption` for single images; multi-image posts upload unpublished photos and attach them to `POST /{page-id}/feed`.
- **Instagram**: create a container with `POST /{ig-user-id}/media` (`image_url`, `caption`, or `is_carousel_item` for carousels and then a `CAROUSEL` container), then `POST /{ig-user-id}/media_publish`.
- Image URLs are signed, time-limited links to `/api/public/renders/[id]`, because Meta fetches images from a public URL. `APP_URL` must be the public HTTPS address.
- Graph API version defaults to `v26.0` (latest at the time of writing).

Requirements to go live:

1. A Meta app with the Instagram Graph API and Pages products, in Live mode.
2. A Facebook Page linked to an Instagram professional account.
3. A long-lived Page access token with `pages_manage_posts`, `pages_read_engagement`, `instagram_basic` and `instagram_content_publish`. App Review is needed for these permissions.
4. Test on a private test Page and account first.

Instagram limits publishing through the API to a rolling 24-hour quota per account and requires feed images between 4:5 and 1.91:1, which the 1080×1350, 1080×1080 and 1200×630 exports satisfy. Stories (1080×1920) are exported for manual upload in Phase 1.

Sources:
- [Instagram content publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/)
- [IG User Media reference](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media)
- [IG User Media Publish](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media_publish)
- [Content publishing limit](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit)
- [Graph API v26.0 announcement](https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/)

## Website import

`/api/products/import` fetches the category pages of healthcaredirect.co, parses product names, features and specifications, and upserts them as *Needs review*. Confirmed products are never overwritten; differences are flagged as *outdated*. If the site cannot be read (it currently fails TLS), the 2026 catalogue in `seed/hcd-catalogue.json` is re-applied. Website imports never read prices. CSV import uses the columns listed in `src/lib/ingest/csv.ts`; a price column is ignored.

## Cron

`GET /api/cron/publish` with `Authorization: Bearer $CRON_SECRET` publishes scheduled posts whose time has passed.
