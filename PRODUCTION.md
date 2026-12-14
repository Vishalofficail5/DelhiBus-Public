# Delhi BUS production setup

Follow the README for Next.js on Vercel. Use `npm run build:legacy` for the separate Vite and Fastify setup below.

The private repository contains the packaged timetable. Keep this file out of the public repository.
The website, including the new MapLibre renderer, is built from client/main.ts and the existing
JavaScript views using Vite. The old image renderer is available if WebGL cannot start.

## Local preview

Use Node 24. Run `npm ci`, `npm run build:legacy`, `npm test`, then `npm run browser`.
Playwright uses installed Edge on Windows and Chromium elsewhere. CI installs Chromium.
Run `npm run serve` and visit http://127.0.0.1:4176/ for the built site.
Without storage or GPS settings, search and timetables work but there are no live positions.
The production commands use the process environment. They do not load local environment files.

## Free Vercel deployment

Keep the packaged timetable in the private project. Supply only DTC_REALTIME_API_KEY in
production. Leave REDIS_URL, DATABASE_URL and SENTRY_DSN unset. Each running function
requests GPS when visitors need it, at most once per 30 seconds per instance. Speed data
needs two readings on the same instance. Multiple instances can fetch separately.
Check function logs for GPS errors. This setup does not send alerts or poll while idle.
The private test workflow runs disposable PostGIS and Redis services without live GPS.

## Prepare a separate test deployment

1. Create an isolated PostgreSQL database with PostGIS and a private Redis service.
   Use encrypted connections for remote services. Use different databases and Redis instances
   for testing and public use. Do not use real credentials in browser settings or source files.
2. Supply DATABASE_URL to the import job through the host's secret settings. Run
   `npm run import-db` once on a new database. This creates the extension if allowed,
   replaces the active timetable and replaces all rows in delhibus_stops in one transaction.
   Back up any existing tracker database before updating. The importer needs schema write access.
   Use a separate read-only account for the API and worker. Both load the schedule at startup.
3. Run one continuous Node service with `npm ci` and `npm run worker`.
   Give it DATABASE_URL, REDIS_URL and DTC_REALTIME_API_KEY. Confirm the provider allows
   polling every 30 seconds before starting it. The worker writes a shared snapshot with a
   90-second lifetime. Speed estimates require two readings. Use automatic process restarts.
4. For Vercel, deploy the Next.js site with its API routes. Configure REDIS_URL
   and DATABASE_URL on the same deployment. With Redis configured, only the worker needs
   the provider key. Without Redis the Vercel functions use their original direct feed mode.
   Without DATABASE_URL they use the packaged schedule. Check /api/catalog and route 425
   before changing the public domain. Restart the worker and redeploy after each import.
5. Alternatively run the full site on a Node host with `npm run build` and `npm run serve`.
   Set NODE_ENV to production, DATABASE_URL and REDIS_URL. Set BIND_ADDRESS to 0.0.0.0
   only when the hosting network requires this. Configure HTTPS at the host. Set TRUSTED_PROXY
   only to the actual reverse proxy IP or network, and restrict direct access to the server.
   The standalone server provides /health and /health/gps. The latter returns 503 without
   a recent worker snapshot. Only the standalone server serves these two paths.
6. Optional SENTRY_DSN enables fixed error messages from the worker and API.
   Configure alert recipients in Sentry. Monitor the public site and GPS freshness
   independently. For Vercel, check /api/live?id=1919 for a response without an error
   and check GPS ages across active routes. An empty route alone does not prove an outage.

## Release checks

The GitHub workflow runs tests with temporary Redis and PostGIS services, synthetic GPS data,
browser tests and a small k6 check. It does not publish the site. Configure required checks
before enabling automatic production deployments. Do not assume Vercel waits for this workflow.
Run `k6 run tests/load.js` only with a local test server on port 4176 and the real feed
disconnected. This checks 15 local requests, not maximum public capacity.

Before a public release, verify the data licence, feed quota and map usage policy.
Test route search, both directions, traffic after two refreshes, depots, and map movement on
a physical phone. Verify alert delivery, Redis outages, worker restarts and recovery on staging.
Keep the previous deployment and matching timetable backup available for rollback.
If checks fail, restore the previous deployment and its matching storage settings.
