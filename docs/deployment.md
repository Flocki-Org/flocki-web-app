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
fallback. Set the destination hostname to your API:

| Action | Source | Destination |
| --- | --- | --- |
| Rewrite | `/browser-auth/*` | `https://flocki-api.onrender.com/browser-auth/*` |
| Rewrite | `/*` | `/index.html` |

On the web origin, check that `GET /browser-auth/status` returns
`{"browser_session":"cookie"}`. Then verify sign-in persists across a reopen
and sign-out clears the cookie. Without the rewrite, the tab-based sign-in
still works but the trusted-device option is hidden.
