# Deploying Flocki Web

## Docker

From the web repository, build the image with `docker build -t flocki-web-app .`.
Start it with PostgreSQL and the API using the Compose file in the
[Flocki API repository](https://github.com/Flocki-Org/flocki-api).
The browser calls `/api/` on the web origin. The nginx container strips that
prefix and forwards the request to the API. Browser code does not call the API
host directly and does not choose the tenant header.

## Church hosts

Each church uses `https://{tenant}.flocki.cloud`. The static web app and `/api/`
share that hostname. Cloudflare stamps `X-Flocki-Tenant` on `/api/` and strips
the prefix before the API. The API keeps its current routes.

Browser paths include:

- `/api/browser-auth/status`, `/api/browser-auth/login`, `/api/browser-auth/refresh`, `/api/browser-auth/logout`
- `/api/website-api/website`, `/api/website-api/website/images/{image_id}`
- `/api/tenant/bootstrap`
- `/api/tenant/setup/exchange`, `/api/tenant/setup/logo`, `/api/tenant/setup/complete`

Setup exchange returns a short-lived `setup_session`. Later setup calls send that session. Logo upload also sends the intended administrator `email` with the multipart `file`. Successful setup does not sign the administrator in; the browser goes to `/login`.

On the church origin, check that `GET /api/browser-auth/status` returns
`{"browser_session":"cookie"}`. Then verify sign-in persists across a reopen
and sign-out clears the cookie.

The old Render browser-auth rewrite is no longer used. Browser requests to the
old Render hosts show the interim apex landing page. The exact legacy
`flocki-admin.onrender.com` host redirects an old Slack OAuth callback
(with a unique `code` and `state`) and recognised signed-link routes to the
original CityChurch pilot origin, preserving the path/query/fragment before
loading the app. A new OAuth flow must start from the church hostname, where
its session-storage state is kept. Old pre-tenant credentials may be expired
or intentionally invalidated by migration; issue new links if needed. Never
copy a browser session or the gateway secret between origins. Update Slack
OAuth registration to the tenant-aware callback scheme before enabling it for
additional churches.

## Apex and www

`https://flocki.cloud` and `https://www.flocki.cloud` show the interim Flocki
landing page. Missing or unknown church hosts send the browser there. API
requests are not redirected to HTML.

## Church website

Coordinate deployment of the matching API and web bundle. The web bundle
requires `/api/tenant/bootstrap` before startup, so deploying it against the
old API alone will not work. Validate the tenant registry, strict gateway
authentication, browser login, and callback configuration during cutover.

Deploy the matching API with tenant bootstrap. The authenticated editor is at `/website`. Grant website editing and publishing permissions under Users & Access. Give global event and sermon view permissions to editors selecting those records.

The public entry point at `/web` and its subpages requires the same SPA fallback as other routes. It skips session restoration, admin routing and notification polling. Visitors fetch only `/api/website-api/website` and its published images on the church host. Keep `/web/*` on the web app. Do not cache private drafts or published data beyond the server's cache directives. Browser code sends no tenant headers.

After deployment, test publishing on a test church, open /web in a signed-out window, follow a multi-page link and refresh it, then unpublish and verify that the data and image URLs return 404. In external mode the selected URL is for outgoing links. The hosted site stays offline.

Page titles and descriptions are set in the browser. A crawler that does not execute JavaScript will see the static shell. Server-rendered link previews require additional hosting integration.

## Local development

Start the API on port 8001, then run the web app on port 3000. The browser uses
`/api/` on `http://localhost:3000`. Vite strips `/api`, proxies to
`http://localhost:8001`, and overwrites `X-Flocki-Tenant` from
`FLOCKI_DEV_TENANT` (default `citychurch`). Set `FLOCKI_API_PROXY_TARGET` if the
API is not on port 8001.
