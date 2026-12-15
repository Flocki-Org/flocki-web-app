# flocki-web-app

[![codecov](https://codecov.io/github/Flocki-Org/flocki-web-app/graph/badge.svg?token=GMFOS8X83U)](https://codecov.io/github/Flocki-Org/flocki-web-app)

Vue 3 client for the Flocki church API. Authenticated pages use a collapsible sidebar on small screens (hamburger + drawer below the `lg` breakpoint) and a fixed 300px sidebar on desktop. Page gutters, login, setup, list tables, and detail layouts scale from phone through tablet to desktop.

Local development needs Node.js 22.12 or newer. The Docker image builds with the Node 24 LTS image. `.node-version` pins 22.23.4 for hosts that read it. Render currently forces Node 16.20.2 with the service environment variable `NODE_VERSION`, and that value overrides `.node-version`. Set `NODE_VERSION` to `22.23.4`, or remove it. `npm run dev` calls the API at `http://localhost:8001`, which is the port published by the `flocki-api` compose file. Set `VITE_API_BASE_URL` to point somewhere else.

```sh
npm install
npm run dev
npm run build
npm run test:unit
npm run lint
```

The nginx image reads `APP_API_PROTOCOL`, `APP_API_URL`, and `APP_API_PORT` when the container starts and writes them into `env-config.js`. `.env` gives the image build those names. Compose overrides them so a browser on the host reaches the API at `localhost:8001`.

```sh
docker build -t flocki-web-app .
```

Start Postgres, the API, and this image from the `flocki-api` compose file.

### First-party browser sessions on Render

Deploy the API change first. On the **flocki-admin** static site, add this Render
Rewrite above the existing SPA fallback. It only routes the browser session
endpoints; it does not change the site's hosting plan or general API routes.

| Action | Source | Destination |
| --- | --- | --- |
| Rewrite | `/browser-auth/*` | `https://flocki-api.onrender.com/browser-auth/*` |

Check that `GET /browser-auth/status` on the **web** origin returns JSON
`{"browser_session":"cookie"}` before deploying the new web bundle. Without the
rewrite, the existing tab-based login continues to work and the trusted-device
option is hidden. After deployment, sign in once and verify first-party
`__Host-flocki-session` is saved, reopening works, and sign-out removes it.
Use `VITE_API_BASE_URL` for the Vite dev proxy and add the frontend origin to
`FLOCKI_CORS_ORIGINS` if using a custom domain or development port.
