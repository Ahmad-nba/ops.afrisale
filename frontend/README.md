# Afrisale Frontend (Next.js)

The App Router frontend hosts the mobile-first seller dashboard and the
Operations Console. Seller access uses a passwordless link and a same-origin
Next.js Backend-for-Frontend (BFF); administrator authentication remains
separate.

## Getting started

```
cd frontend
npm install
cp .env.local.example .env.local   # edit if backend lives elsewhere
npm run dev
```

Configure `SELLER_API_BASE_URL`, `SELLER_APP_ORIGIN`, and `SELLER_BFF_SECRET`
in `.env.local`. The BFF secret must match FastAPI's `SELLER_BFF_SECRET`.
Then open a current access link sent by Afrisale on WhatsApp; it targets
`/seller/access#<one-time-credential>`. The access page removes the fragment,
exchanges the credential through the same-origin BFF, and the BFF sets an
HttpOnly session cookie.

## Pages

- `/seller/access` — exchanges the one-time fragment credential.
- `/seller/upload` — creates a product through `/api/seller/products`.
- `/seller/catalogue` — reads `/api/seller/catalogue`.
- `/seller/orders` — reads orders and completes them through `/api/seller/orders`.

Seller browser requests use same-origin BFF routes. The BFF forwards the
HttpOnly-cookie session credential to FastAPI in a Bearer authorization header.
The browser never reads that session credential.

## Configuration

Required deployment settings:

- `SELLER_API_BASE_URL`: FastAPI origin used server-side by the seller BFF.
- `SELLER_APP_ORIGIN`: exact frontend origin accepted by CSRF Origin checks.
- `SELLER_BFF_SECRET`: server-only shared secret matching the FastAPI value;
  never prefix it with `NEXT_PUBLIC_`.
- `NEXT_PUBLIC_API_BASE_URL`: existing public admin API origin.

Production BFF route handlers run on the Node.js runtime. Serve the frontend
over HTTPS so the production `__Host-afrisale_seller_session` cookie can use
`Secure`; do not configure a cookie `Domain`. Configure the matching BFF
secret on Cloudflare and FastAPI, and allow the BFF server to reach the FastAPI
origin. The seller BFF does not require browser-to-FastAPI CORS access.

For local HTTP development, the BFF uses a separate non-`__Host-` cookie name
without `Secure`; production always uses the Secure `__Host-` cookie. Never
set production `SELLER_APP_ORIGIN` to a wildcard or omit it.

Run `npm test` to build the app and execute the seller BFF integration suite
against a local mock FastAPI service.

## Deploying to Cloudflare Workers

The app deploys to Cloudflare Workers through the OpenNext adapter
(`@opennextjs/cloudflare`). Configuration lives in `wrangler.jsonc` and
`open-next.config.ts`.

```
cd frontend
npm run preview   # build for Workers and run it locally on http://localhost:8787
npm run deploy    # build and deploy (run `npx wrangler login` first)
```

For `npm run preview`, copy `.dev.vars.example` to `.dev.vars` and fill it
in; `.dev.vars` is git-ignored. In production, set `SELLER_API_BASE_URL`,
`SELLER_APP_ORIGIN` and `SELLER_BFF_SECRET` (as a secret) under the Worker's
Variables and Secrets, and set `NEXT_PUBLIC_API_BASE_URL` under Builds > Build
variables, because `NEXT_PUBLIC_` values are inlined at build time. For Git
deploys, use `frontend` as the root directory and `npm run deploy` as the
deploy command. `SELLER_APP_ORIGIN` must be the exact Worker or custom-domain
origin.
