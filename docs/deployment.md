# Deploying Flocki Web

## Docker

From the web repository, build the image with `docker build -t flocki-web-app .`.
Start it with PostgreSQL and the API using the Compose file in the
[Flocki API repository](https://github.com/Flocki-Org/flocki-api).
The nginx container writes `APP_API_PROTOCOL`, `APP_API_URL` and
`APP_API_PORT` to `env-config.js` at startup. Those settings must point to
the API as seen by the browser, not to a Docker-only hostname.

## Render static site

Use the Node version in [`.node-version`](../.node-version), run
`npm ci && npm run build`, and publish `dist`. If the service has an older
`NODE_VERSION` override, update or remove it. Set `VITE_API_BASE_URL` to the
deployed API and add the web origin to the API's `FLOCKI_CORS_ORIGINS`.

For first-party browser sessions, put the browser-auth rewrite above the SPA
fallback. Set the destination hostname to your API. The `flocki-admin` rules
are declared in [`render.yaml`](../render.yaml):

| Action | Source | Destination |
| --- | --- | --- |
| Rewrite | `/browser-auth/*` | `https://flocki-api.onrender.com/browser-auth/*` |
| Rewrite | `/*` | `/index.html` |

On the web origin, check that `GET /browser-auth/status` returns
`{"browser_session":"cookie"}`. Then verify sign-in persists across a reopen
and sign-out clears the cookie. Without the rewrite, the tab-based sign-in
still works but the **Keep me signed in** option is hidden.

## Church website

Deploy the matching API with revision 023 first. The authenticated editor is at `/website`. Grant website editing and publishing permissions under Users & Access. Give global event and sermon view permissions to editors selecting those records.

The public entry point at `/web` and its subpages requires the same SPA fallback as other routes. It skips session restoration, admin routing and notification polling. Visitors fetch only `/website-api/website` and its published images. The default API origin comes from the existing runtime/build settings. Set `VITE_WEBSITE_API_BASE_URL` to a separate visitor service origin at build time to isolate traffic. Omit the /website-api suffix. Configure CORS for the actual web origin.

When proxying on the web host, route `/website-api/*` to the API before the static SPA fallback, preserving the path. Keep `/web/*` on the web app. Do not cache private drafts or published data beyond the server's cache directives. No tenant headers are sent by browser code.

After deployment, test publishing on a test church, open /web in a signed-out window, follow a multi-page link and refresh it, then unpublish and verify that the data and image URLs return 404. In external mode the selected URL is for outgoing links. The hosted site stays offline.

Page titles and descriptions are set in the browser. A crawler that does not execute JavaScript will see the static shell. Server-rendered link previews require additional hosting integration.

### Church-host gateway cutover

Church hostnames use their own `/api` base and same-origin `/browser-auth`.
The existing single-church Render web origin redirects browser navigation to
`https://citychurch.flocki.cloud` before importing app/session code. The
original path, query and fragment are retained so existing public links
and Slack OAuth callbacks work without a new registration; sign in on the
church hostname before connecting Slack. Existing sessions on the old
origin are not copied across origins. Assets remain available to Cloudflare
from the static site; do not add an unconditional Render catch-all redirect
that also redirects Cloudflare's asset fetches.

Deploy this web change **before** enabling strict gateway authentication in
the API. Other clients must use their own registered church host and must
never receive the shared gateway secret.
