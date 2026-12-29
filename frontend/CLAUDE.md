# CLAUDE.md — Afrisale Frontend (ops.afrisale)

> Repository: `Ahmad-nba/ops.afrisale`
> Default branch observed: `main`
> This is the frontend-specific guide. Apply the shared Afrisale product and engineering principles from the root/project instructions where available. The repository code is the implementation source of truth.

## 1. Product and repository responsibility

This repository contains the Afrisale web frontend. The application currently combines two distinct experiences:

1. **Seller dashboard** — a mobile-first, passwordless seller workspace for managing products/catalogue and orders.
2. **Operations Console** — an internal admin interface for monitoring platform health, business/runtime metrics, AI/provider status, messaging and logs.

The frontend is a client of the Afrisale FastAPI backend. It must not become the source of truth for authorization, pricing, order state, business rules, or operational metrics.

The product's current pilot is WhatsApp commerce. SMS/Africa's Talking is out of scope unless the product owner explicitly changes scope.

## 2. Verified stack and repository layout

The checked-in `frontend/package.json` currently specifies:
- Next.js 15.5.31 (App Router), deployed to Cloudflare Workers with `@opennextjs/cloudflare`
- React / React DOM 18.3.1
- TypeScript 5.4.5
- Tailwind CSS 3.4.4
- Node test runner for the seller BFF integration test

Do not silently upgrade these packages or migrate frameworks as part of an unrelated task.

The repository currently has a `frontend/` application directory:

```text
frontend/
├── app/
│   ├── api/seller/              # Same-origin seller BFF route handlers
│   ├── admin/
│   │   ├── login/               # Admin login
│   │   └── (dashboard)/         # Operations Console pages
│   │       ├── ai/
│   │       ├── business/
│   │       ├── logs/
│   │       ├── messaging/
│   │       ├── runtime/
│   │       ├── settings/
│   │       └── page.tsx         # Overview
│   ├── seller/
│   │   ├── access/              # One-time access-link exchange UI
│   │   ├── upload/
│   │   ├── catalogue/
│   │   └── orders/
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── admin/                   # Operations Console UI building blocks
│   └── seller/                  # Seller UI shell
├── lib/
│   ├── admin/                   # Admin API, auth, hooks, types, adapters
│   ├── seller/                  # Seller BFF/auth helpers
│   ├── api.ts                   # Shared API client functions/types
│   └── format.ts
├── tests/
│   └── seller-bff.test.mjs
├── package.json
├── next.config.mjs
├── tailwind.config.ts
└── tsconfig.json
```

This tree is a guide, not a complete inventory. Inspect the current tree before editing.

### Important module responsibilities

- `app/seller/**`: Seller-facing pages.
- `components/seller/SellerLayoutClient.tsx`: Seller navigation and authenticated/unauthenticated/error states.
- `lib/seller/auth-context.tsx`: Seller session state, expiry handling and logout.
- `lib/seller/bff.ts`: Server-only BFF security, cookie handling, request validation, body limits and backend forwarding.
- `app/api/seller/**/route.ts`: Same-origin server route handlers bridging browser requests to FastAPI.
- `lib/api.ts`: Shared browser API functions and domain types; inspect whether a function is seller- or admin-facing before changing it.
- `app/admin/**`: Operations Console pages.
- `components/admin/**`: Admin shell, navigation, cards, tables, indicators and other UI primitives.
- `lib/admin/admin-api.ts`: Admin API integration.
- `lib/admin/auth-context.tsx`: Admin authentication state.
- `lib/admin/hooks.ts`: Data-fetching hooks for admin views.
- `lib/admin/types.ts`: Admin response types.
- `lib/admin/logs-adapter.ts`: Log view data adapter. The current Logs page explicitly describes its data as sample data; verify before representing it as live.
- `tests/seller-bff.test.mjs`: Seller BFF integration tests using a local mock backend.

## 3. Seller experience and authentication boundary

The README documents the following access design. Verify actual behavior in code before changing it.

### Passwordless access flow

1. Seller receives an access link through Afrisale's WhatsApp workflow.
2. Link targets `/seller/access#<one-time-credential>`.
3. The access page reads the fragment and exchanges the one-time credential through the same-origin Next.js BFF.
4. The BFF forwards the exchange to FastAPI using the server-only `SELLER_BFF_SECRET`.
5. FastAPI returns seller identity/session information.
6. The BFF stores the session credential in an HttpOnly cookie and returns only a non-sensitive success response to the browser.
7. Subsequent browser requests call same-origin `/api/seller/**` routes. The BFF reads the cookie and forwards the session as a Bearer token to FastAPI.

The browser must never read or store the raw seller session credential in JavaScript-accessible storage.

### Cookie and BFF rules

The current BFF implementation uses:
- Production cookie name: `__Host-afrisale_seller_session`.
- Development cookie name: `afrisale_seller_session_dev`.
- Production cookie attributes: `Secure; HttpOnly; SameSite=Lax; Path=/`, without a `Domain` attribute.
- Session max age currently set to 3600 seconds in `setSessionCookie`.
- Origin validation against `SELLER_APP_ORIGIN`.
- A required custom CSRF header: `x-afrisale-request: seller-bff`.
- Server-side backend requests with `cache: no-store`, redirects rejected, and a 12-second timeout.
- Bounded JSON/product request bodies and image size/type validation.
- A server-only module guard (`import "server-only"`).

Never weaken these protections for convenience. Do not expose `SELLER_BFF_SECRET`, seller credentials, cookie contents or authorization headers to client bundles, logs, error messages or telemetry.

For any seller BFF change, inspect all related route handlers and tests. Preserve consistent origin/CSRF checks, input validation, request limits, no-store behavior, timeout handling and response-header allowlisting.

### Seller authentication test cases

When changing seller access/session behavior, cover as relevant:
- Missing/malformed/expired/reused one-time credential.
- Invalid origin or missing/invalid CSRF marker.
- Missing or weak BFF secret configuration.
- Malformed upstream response.
- Backend unavailable/timeout/non-2xx.
- Cookie flags and environment-specific cookie name.
- Missing/expired session and 401 cookie clearing.
- Logout and session expiry UI.
- No credential leakage into browser-visible JSON, local storage, logs or URLs after exchange.

## 4. Operations Console and admin boundary

The Operations Console is a separate application surface from the seller dashboard. Keep its layout, auth and navigation independent.

Observed admin sections include overview, AI, business, logs, messaging, runtime and settings. The overview currently consumes health/readiness, runtime and business summary data and presents metrics such as conversation activity, order totals, success rate, latency, recovery queue and estimated AI cost.

Critical requirements:
- Display backend-provided metrics; do not fabricate values or present placeholders/sample data as production telemetry.
- Clearly label stale, missing, unavailable, estimated and sample data.
- Keep metric definitions and units aligned with the backend contract.
- Do not infer system health from one metric alone if the backend exposes separate health/readiness signals.
- Avoid misleading green/healthy states when data is missing or stale.
- For logs, preserve correlation IDs and timestamps where available. Never expose secrets, access tokens, full session credentials or unnecessary personal data.
- Treat customer phone numbers and conversational content as sensitive operational data. Display only what is needed for the task and follow the backend's access controls.
- Admin authorization must be enforced by the backend. A client-side route guard is UX, not a security boundary.

The example environment file includes `NEXT_PUBLIC_ADMIN_AUTH_DISABLED=true` as a development-only option. Never enable this on a public/production deployment. Public `NEXT_PUBLIC_*` variables are bundled into browser code and must never contain secrets.

## 5. Backend integration and environment

Current `.env.local.example` documents:

| Variable | Purpose | Exposure |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Public FastAPI origin used by existing admin browser requests | Public |
| `SELLER_API_BASE_URL` | FastAPI origin used server-side by seller BFF | Server-only |
| `SELLER_APP_ORIGIN` | Exact frontend origin for BFF Origin checks | Server-only |
| `SELLER_BFF_SECRET` | Shared secret matching FastAPI configuration | Server-only |
| `NEXT_PUBLIC_ADMIN_AUTH_DISABLED` | Development-only admin auth bypass | Public; never true in production |
| `NEXT_PUBLIC_ADMIN_DEV_EMAIL` | Optional development display identity | Public; development only |

Do not assume these are the only production variables. Inspect the relevant code and deployment configuration.

The README says the seller BFF does not require browser-to-FastAPI CORS access. Keep seller traffic same-origin through the BFF. Admin API access currently uses `NEXT_PUBLIC_API_BASE_URL`; do not migrate it casually as part of seller work.

For production:
- Serve over HTTPS.
- Set `SELLER_APP_ORIGIN` to the exact deployed origin.
- Configure the same strong `SELLER_BFF_SECRET` in frontend hosting and FastAPI.
- Keep the secret out of all `NEXT_PUBLIC_*` variables.
- Ensure the server-side frontend runtime can reach the FastAPI origin.
- Never use wildcard origins for production seller BFF checks.

## 6. UI and design conventions

Follow the existing visual language and reusable components rather than introducing a new design system without approval.

Observed conventions:
- Tailwind utility classes.
- Light interface with slate-based surfaces and text.
- Existing brand utility currently defined as teal: `brand.DEFAULT #0F766E`, `brand.dark #115E59`, `brand.light #CCFBF1`.
- Seller experience is intentionally compact/mobile-first.
- Admin experience uses a wider dashboard layout, reusable metric cards, tables, status badges, alerts, skeletons and refresh controls.

Do not replace the current teal palette with another remembered or proposed brand palette without an explicit design task. The checked-in Tailwind configuration is authoritative.

UI quality requirements:
- Responsive behavior from narrow mobile widths through desktop.
- Accessible labels, semantic controls, visible focus states and keyboard interaction.
- Loading, empty, error, stale and success states for data-backed views.
- Avoid layout shifts where practical.
- Use existing components when they fit; extend them consistently.
- Do not use fake metrics, invented records or arbitrary hardcoded business values outside clearly marked fixtures/examples.
- Format currency, dates, percentages and durations consistently with existing format helpers and backend units.

## 7. API contract and state management

Before changing a page or API call:
1. Inspect its API helper and type definitions.
2. Inspect the corresponding BFF route, if it is a seller action.
3. Inspect the backend endpoint/contract when available.
4. Trace loading, success, error, unauthorized and retry states.
5. Check whether multiple views consume the same type/function.

Do not duplicate API request logic in page components when a shared helper or adapter is appropriate. Do not create an entirely new client/state-management library without a demonstrated need.

For orders:
- The backend is the source of truth for order state and transitions.
- Never mark an order completed only in local UI state.
- Reflect the persisted backend response after mutation.
- Prevent accidental duplicate submissions and show actionable failures.
- Preserve idempotency expectations of backend operations.
- Keep buyer/seller notification behavior on the backend; the frontend should not independently send WhatsApp notifications.

For metrics/logs:
- Use documented backend response schemas.
- Preserve correlation identifiers.
- Distinguish measured values from estimated or derived values.
- Handle missing and partial data explicitly.

## 8. Engineering rules

- Make the smallest complete change for the requested task.
- Do not perform broad refactors during focused feature work.
- Preserve existing routes, API contracts and auth boundaries unless the task requires a deliberate change.
- Keep TypeScript types explicit; avoid `any` unless justified and isolated.
- Treat all browser input and backend responses as untrusted.
- Do not put secrets in client components, public environment variables, URLs, source maps or logs.
- Do not introduce dependencies without a clear benefit.
- Do not upgrade Next.js/React/Tailwind/TypeScript as incidental cleanup.
- Avoid unsafe HTML rendering and unsanitized dynamic content.
- Do not bypass TypeScript, lint, tests or build checks merely to make a change pass.
- Do not commit, push, deploy or change repository settings unless explicitly requested.
- Never claim production behavior is verified from a local build or mocked integration test.

## 9. Commands and verification

Run commands from `frontend/` unless repository scripts indicate otherwise.

Documented commands:

```bash
npm install
npm run dev
npm run build
npm test
npm start
```

Current package scripts:
- `dev`: `next dev -p 3000`
- `build`: `next build`
- `start`: `next start -p 3000`
- `lint`: `next lint` (check compatibility with the installed Next.js version before relying on this script)
- `test`: runs production build, then `node --test ./tests/seller-bff.test.mjs`

The test script does not currently imply comprehensive page/component tests. Be explicit about coverage. Use the lockfile and avoid changing dependency versions unless required.

After a change:
- Run the most targeted relevant test.
- Run `npm test` for meaningful BFF/auth changes when practical.
- Run `npm run build` for frontend changes.
- Run lint/type-check commands only where supported by the checked-in tooling.
- Inspect the final diff for unrelated edits and accidental secret exposure.

Report exact commands and real outcomes. If a check cannot run, explain why.

## 10. Required workflow for Claude Code

### A. Orient first
At the start of a task:
1. Confirm repository, branch and working-tree state.
2. Read this file and any nested `CLAUDE.md` instructions.
3. Inspect package scripts, configuration and relevant directory structure.
4. Read the implementation, consumers, tests and API contracts involved.
5. Trace the full user/data flow before proposing edits.

### B. Diagnose and plan
For non-trivial changes, first report:
- Current behavior, with file paths/symbols.
- The actual defect or unmet requirement.
- Verified facts versus assumptions.
- Proposed minimal solution and files to change.
- API/security/accessibility/data implications.
- Acceptance criteria and verification plan.

Audits and investigation requests are read-only unless implementation is explicitly requested. Ask one focused question if a material product or contract decision is ambiguous.

### C. Implement only within scope
- Make focused changes.
- Update tests and types with behavior changes.
- Preserve separate seller/admin architecture.
- Keep frontend/backend contracts aligned.
- Do not alter backend code from this repository; identify the required backend change separately unless the user explicitly authorizes work in both repositories.

### D. Verify and report
Finish with:
1. Outcome.
2. Files changed.
3. Behavior/API changes.
4. Exact tests/build/lint checks and results.
5. Known gaps and production checks still outstanding.
6. Recommended next step.

Distinguish local implementation, automated-test verification, external-service verification and production deployment.

## 11. First-session instruction

When first opened in this repository, do not immediately modify code. Perform a read-only **Frontend Codebase Orientation Report**.

Cover:
1. Actual App Router structure and component/module boundaries.
2. Seller route/page flow and passwordless access/session lifecycle.
3. BFF routes, request validation, cookie/CSRF protections and upstream API calls.
4. Operations Console route structure, admin auth and data-fetching architecture.
5. API contracts and where backend integration is direct versus BFF-mediated.
6. Which admin views use live backend data versus sample/adapted data.
7. Styling/design system and responsive conventions.
8. Package scripts, tests, build status and technical debt.
9. Discrepancies between this file, README and implementation.
10. Prioritized recommendations.

Cite file paths and symbols. Do not expose secret values. Do not modify files, install packages, run migrations, commit, push or deploy during this first pass. End with the next engineering priorities and wait for direction.
