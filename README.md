# HealthCare Direct · Content Engine

An AI social content studio for HealthCare Direct (K) Ltd (Nairobi, est. 1996) and its HealthCare and HandCare brands. Choose confirmed products, write a brief, and the app plans the posts, writes captions, designs on-brand graphics around the real product photo, checks them, and takes them through review, approval, scheduling and (simulated) publishing.

This is **Phase 1**: website ingestion, product library, brand kit, content studio, strategy, captions, graphics, visual editing, approval and export. See [docs/roadmap.md](docs/roadmap.md).

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

No keys are needed to try it. Without credentials every integration runs in a labelled demo mode, shown in the sidebar and on Settings:

| Integration | Without keys | With keys |
| --- | --- | --- |
| Database, auth, files | Local JSON file and files in `.data/`, one demo admin | Supabase Postgres, Auth and Storage |
| Strategy and copy | Rule-based templates that use only confirmed facts | Claude (`claude-opus-5-5`) with schema-validated output |
| Backgrounds | Built-in gradients and shapes | OpenAI image generation (backgrounds only) |
| Background removal | Built-in, plain light backgrounds only | remove.bg |
| Publishing | Simulated, nothing leaves the app | Meta Graph API, only with `META_LIVE_PUBLISHING=true` |

Copy `.env.example` to `.env.local` to turn integrations on. `npm run seed:reset` wipes the local demo data; the catalogue is re-seeded on the next request.

## Try the main flow

1. **Product Library** → open *Nitrile Examination Gloves – Powder-free (Yellow)*. Imported products start as *Needs review*. Upload the real product photo, tick the selling points the AI may use, and press **Confirm product**.
2. **Content Studio** → select the gloves and write: *Create five professional Instagram and Facebook posts promoting these gloves to hospitals and food processing companies in Kenya.*
3. You get five distinct concepts (spotlight, features, industry, supplier, bulk) for both audiences, each in 4:5, 1:1, 9:16 and 1.91:1, with captions, hashtags, alt text, quality checks and proposed EAT publishing slots.
4. Ask for changes in the chat: *Make the product larger*, *Remove the blue background*, *Reduce the amount of text*, *Create three variations*. Each change makes a new version.
5. **Edit layers** opens the visual editor (drag, resize, text, colours, layers, undo/redo, align, platform previews, PNG/JPEG export, templates).
6. **Approval Queue** → approve, then schedule. Any later edit withdraws approval. Scheduled posts publish exactly the approved version (checked by content hash).
7. **Content Calendar** → drag posts between days; *Publish due posts now* runs the simulated publisher.

## Safeguards built in

- Only **confirmed** products can be used, and only the selling points and **verified** certifications a person approved can appear as claims. A rule-based claim guard checks every headline, caption and text layer, even in Claude mode, and blocks invented certifications, standards, sterility, clinical or health-outcome claims, superlatives, any price or price wording, and availability.
- Product photos are composited, never generated or redrawn, and always keep their aspect ratio. AI is used only for backgrounds.
- Nothing publishes without a person approving that exact version. Editing invalidates approval. Publishing is idempotent per post, version and platform.
- Simulated AI and publishing are labelled as such everywhere. Quality checks never claim legal or medical compliance.
- Secrets stay on the server. The browser only receives the public Supabase URL and anon key.
- Sensitive products (for example adult diapers) get a tone check against fear-based or undignified wording.

## Scripts

| | |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build |
| `npm test` | Vitest: the end-to-end pipeline and unit tests (demo mode, nothing is published) |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm run seed:reset` | Reset local demo data |

## Docs

- [Architecture](docs/architecture.md)
- [API and integrations](docs/integrations.md) (Claude, image generation, background removal, Meta)
- [Deployment](docs/deployment.md) (Supabase, Vercel, cron)
- [Roadmap](docs/roadmap.md)

## Data notes

The source of truth is HealthCare Direct's official **Catalogue 2026** (PDF) and the **October 2026 price list**. `seed/hcd-catalogue.json` holds 35 products built from them, with item codes, specifications, sizes, packing and the certification claims printed in the catalogue (stored as unverified until a certificate is attached). Two products the price list no longer carries are marked likely discontinued and are not seeded.

**Pricing is never published.** Prices, VAT and commercial terms were stripped before the data entered this repo. The product model has no editable price, CSV imports ignore any price column, agent prompts never receive a price, and QA blocks KES, Ksh, `/=` and words such as price, pricing or cheap in any headline, caption or text layer.

Images come from two places: HealthCare Direct's own photos (`seed/product-photos`, indexed in `index.json`) and the product cut-outs and packaging shots extracted from the catalogue (`seed/catalogue-images`). Studio cut-outs rank first, then catalogue cut-outs, then packaging. Photos showing expiry dates, lot panels or another maker's logo are stored but never used in designs. All images are marked unreviewed, and packaging artwork (including any certification marks printed on it) is shown exactly as supplied. Brand colours are the catalogue's vector values: navy #2E3192, red #ED1C24, cyan #00ADEF and deep navy #2D307E. They will follow the Figma brand guideline once it is approved. Logo crops from the catalogue are in `seed/brand`; replace them with the vector logos.
