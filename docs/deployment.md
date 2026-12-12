# Deployment

The local JSON store is for development only. Serverless hosts have a read-only, per-instance file system, so production needs Supabase.

## 1. Supabase

1. Create a project (choose a region close to Nairobi, such as `eu-west` or `af-south` if offered).
2. Run the migration: `supabase db push`, or paste `supabase/migrations/20261212000000_init.sql` into the SQL editor. It creates the tables, indexes, an append-only audit log, the `profiles` table and a private `content-engine` storage bucket.
3. Create users in Authentication → Users, then set roles:
   ```sql
   update profiles set role = 'admin', full_name = 'Name' where id = '<user uuid>';
   ```
4. The first request seeds the brands, company profile and catalogue.

## 2. Vercel (or any Node host)

1. Import the repository. Framework: Next.js.
2. Set environment variables from `.env.example`. At minimum: the three Supabase values, `APP_URL` (the public HTTPS URL) and `CRON_SECRET`. Add `ANTHROPIC_API_KEY` for Claude.
3. Deploy. `vercel.json` runs `/api/cron/publish` every five minutes; Vercel sends `CRON_SECRET` as the bearer token. On the Hobby plan crons run at most daily, so use Pro, or call the endpoint from Supabase `pg_cron` or another scheduler.
4. Leave `META_LIVE_PUBLISHING` unset on preview deployments.

`sharp` and `@resvg/resvg-js` are native modules listed in `serverExternalPackages`; fonts in `public/fonts` are traced into the server bundle.

## 3. Checks before go-live

- Confirm brand colours and logos in the Brand Kit against official guidelines.
- Upload real product photography and confirm each product.
- Verify certifications with documents before ticking them.
- Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`.
- Test Meta publishing on a test Page and Instagram account first.
- Replace the in-memory rate limiter if running more than one instance.
