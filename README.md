# Flocki Web

[![codecov](https://codecov.io/github/Flocki-Org/flocki-web-app/graph/badge.svg?token=GMFOS8X83U)](https://codecov.io/github/Flocki-Org/flocki-web-app)

Flocki is a church planning app for service leaders and ministry teams. This is its Vue 3 frontend.

- Build a running order, save templates and follow the service in Sunday View.
- Find songs and charts, make song booklets and link sermons to services.
- Manage ministries, rosters, groups and the church calendar.

## Run locally

Install Node.js 22.12 or newer (see [`.node-version`](.node-version)) and start the [Flocki API](https://github.com/Flocki-Org/flocki-api) on port 8001.

```sh
npm ci
npm run dev -- --port 3000 --strictPort
```

Open [localhost:3000](http://localhost:3000). The browser calls `/api/` on that origin. Vite proxies those requests to the API and sets the development tenant header.

## Checks

```sh
npm run test:unit -- --run
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for testing and coverage, [deployment](docs/deployment.md) for Docker and Render, and [Opengrep](docs/opengrep.md) for static scans.

## Architecture

[Church organisation and software access](docs/organisation-and-access.md)

## Application monitoring (Sentry)

Set `VITE_SENTRY_DSN` in the Vite build environment (or in an ignored
`.env.local` for development) to turn monitoring on. Optionally set
`VITE_SENTRY_ENVIRONMENT` and `VITE_SENTRY_RELEASE`. Tracing samples 100% in
development and 10% elsewhere. Vue exceptions are collected across the entry
points; error messages, component props, tenant URLs, user identity, cookies,
request bodies, breadcrumbs, raw logs and session replay are not sent.
The production release should use the deployment commit SHA; upload source maps
through a build-only Sentry auth token before enabling production monitoring.
