# Architecture

## 1. Environment findings (Phase 0 inspection, 2026-12-08)

| Item               | Finding                                                | Consequence                                                                                          |
| ------------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Repository         | Empty git repo on `main`, no commits, only `.DS_Store` | Greenfield. Nothing to preserve or migrate.                                                          |
| Node.js            | v22                                                    | Fine for Next.js, Expo and Drizzle tooling                                                           |
| Package managers   | npm 10, pnpm installed; no bun                         | Use **pnpm workspaces**                                                                              |
| Docker / psql      | Not installed                                          | Local and CI tests use **PGlite** (in-process Postgres) or a Neon dev branch, so no Docker is needed |
| Vercel / Neon CLIs | Not installed                                          | Installed per project as dev dependencies when deployment work starts                                |
| Git remote         | None                                                   | Needed before CI (GitHub Actions) and Vercel previews                                                |
| Brand assets       | Not supplied                                           | Brand placeholders and a config system (section 6)                                                   |

## 2. System overview

```
                 ┌──────────────────────┐       ┌───────────────────────┐
  Browser ──────▶│  apps/web (Next.js)  │       │  apps/mobile (Expo)   │
                 │  RSC pages + UI      │       │  screens only         │
                 │  /api/v1 route hdlrs │◀──────│  @repo/api-client     │
                 └──────────┬───────────┘ REST  └───────────────────────┘
                            │ calls
                 ┌──────────▼───────────┐
                 │  packages/core       │  services, entitlement engine,
                 │  (business logic)    │  classroom permission engine
                 └──┬────────┬───────┬──┘
                    │        │       │ provider interfaces
        ┌───────────▼┐  ┌────▼────┐ ┌▼──────────────────────────────────┐
        │ packages/db │  │ auth    │ │ adapters: LiveKit, Razorpay,      │
        │ Drizzle     │  │ (Better │ │ storage (S3 API), email, realtime,│
        │ → Neon PG   │  │  Auth)  │ │ rate limiter                      │
        └─────────────┘  └─────────┘ └───────────────────────────────────┘

  Inbound webhooks: Razorpay ─▶ /api/v1/webhooks/razorpay
                    LiveKit  ─▶ /api/v1/webhooks/livekit
  Scheduled jobs:   Vercel Cron ─▶ /api/v1/internal/cron/* (expiry, reminders, session generation)
```

The API comes first. Every capability is a REST endpoint under `/api/v1`, and the web and mobile
apps both call it. Web Server Components may call `packages/core` services directly for reads,
because that is the same code the route handlers call. Business logic never lives in a component,
a screen or a route handler.

## 3. Monorepo layout

```
/
├── apps/
│   ├── web/                 Next.js App Router: pages, /api/v1 route handlers, shadcn/ui
│   └── mobile/              Expo app (expo-router, src/app), uses api-client only
├── packages/
│   ├── validation/          Reusable Zod primitives (email, password, hex colour, pagination…)
│   │                        and createEnv() for server/client env validation
│   ├── contracts/           API shapes: request/response schemas, envelopes, error codes,
│   │                        enums (roles, classroom modes, statuses), API version
│   ├── api-client/          Typed fetch client built on contracts (web client components + mobile)
│   ├── design-tokens/       Brand config + placeholders, contrast-checked semantic theme,
│   │                        CSS-variable renderer (web) and theme object (mobile)
│   ├── core/                Domain services and rules, server-only: auth (Better Auth wiring,
│   │                        actor, RBAC), rate limits, audit log, me and admin services, email,
│   │                        development seed; later entitlements, enrollment, classroom, billing
│   └── db/                  Drizzle schema, SQL migrations, client factory (Neon or PGlite),
│                            migrator, test database harness, production guards
├── docs/
├── tsconfig.base.json       Strict compiler options shared by packages/*
├── eslint.config.mjs        ESLint for packages/* (each app owns its own config)
├── vitest.config.ts         Test projects for packages/*
└── pnpm-workspace.yaml      Workspaces, version catalog, hoisted linker
```

Package names use the `@repo/*` scope. Internal packages export TypeScript source with no build
step (D-21). The web and mobile apps keep separate build configuration: each has its own
`tsconfig.json`, ESLint config, env module and bundler (Turbopack and Metro).

Dependency rules, enforced by ESLint import boundaries:

- `validation` depends on nothing internal. `contracts` and `design-tokens` depend on `validation` only. They run everywhere: web, mobile and server, and may not import Next.js, React Native or Expo.
- `api-client` depends on `contracts` only.
- `core` depends on `contracts`, `validation` and `db`. It is server-only and is never imported by `mobile` or by client components.
- `apps/mobile` may import `validation`, `contracts`, `api-client` and `design-tokens`. It may not import `core` or `db`.
- Deep imports (`@repo/x/src/...`) are blocked. Use each package's public entry point.

## 4. Layers inside a request

```
Route handler (apps/web/src/app/api/v1/.../route.ts), wrapped in apiRoute()
  1. request id; CSRF origin check for cookie-authenticated mutations
  2. parse + validate body and query with the contracts Zod schemas (path params in the handler)
  3. resolve the actor (cookie session on web, signed bearer token on mobile), reloading role,
     status and permissions from the database; check the route's required permissions
  4. call a core service with (actor, input, request meta)
Core service
  5. authorization (permission + scope: "is this instructor assigned to this batch?")
  6. rate limits where the operation needs them (auth today)
  7. business rules, inside a DB transaction where needed
  8. audit log entry in the same transaction for critical actions
Response
  9. map the result to the contract shape (never raw rows); AppError and ZodError become the error
     envelope in one place; anything else is logged and returned as INTERNAL_ERROR
```

The authorization checks live in `core` services, not only in route middleware. That way RSC
reads, route handlers and cron jobs all get the same checks.

Web pages: each role area (`/student`, `/instructor`, `/admin`) has a layout that resolves the
session inside `<Suspense>` (required by Cache Components) and redirects signed-out visitors to
`/login` or returns a 404 for other roles. That gate is for navigation; data reads still go through
core services with the current actor (SECURITY.md §4).

## 5. Key flows

### 5.1 Joining a live class

```
Student clicks Join ─▶ POST /api/v1/classes/{id}/join
  core.classroom.join(actor, classId)              (packages/core/src/classroom, D-39)
    ✓ signed in
    ✓ student → active base subscription (entitlementsFor: DB state, server clock)
    ✓ member of the class's batch (404 otherwise; 403 NOT_ENROLLED for former students)
    ✓ mode needs an add-on? Interactive without it → watch-only; Premium without it → 403
    ✓ class live, inside the window (−15 min … scheduled end), not locked, not removed
    ✓ instructor of the batch or admin → host
  → permission set from mode × role × entitlements × host decisions × recording consent
  → mint LiveKit token (10 min TTL, identity = user id, one room, only the allowed sources,
    no roomAdmin / roomRecord / canUpdateOwnMetadata)
◀─ { serverUrl, token, expiresAt, permissions, limitedBy, class }
Client connects to LiveKit with the token (LiveKit refreshes it while connected).
LiveKit webhooks ─▶ POST /api/v1/webhooks/livekit (signature + body hash, once per event id)
  participant_joined/left → attendance segments; room_finished → class completed + attendance.
Host actions (mute, block devices, allow screen share, remove, lock, spotlight, record, end) go
through /api/v1 ─▶ core ─▶ LiveKit RoomService / Egress, audit logged. Clients never self-elevate.
```

### 5.2 Buying a subscription or add-on (Razorpay)

Implemented in Phase 5 (`packages/core/src/billing/service.ts`; D-43 to D-45).

```
POST /api/v1/checkout/orders  { planId?, addonIds[] }   header Idempotency-Key
  core: student only; plans and add-ons on sale; prices and periods from the DB (never the client);
        add-on rules (D-06); renewals stack after the last paid plan
  → payments row (pending, receipt RCPT-YYYY-NNNNN, line items) → Razorpay Orders API (paise)
◀─ { paymentId, quote, razorpay: { keyId, orderId, amountPaise, currency, prefill } }
Browser opens Razorpay Checkout (checkout.razorpay.com).
POST /api/v1/checkout/verify { paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
  → HMAC-SHA256(order_id|payment_id, key_secret), constant-time compare
  → GET Razorpay /payments/{id}: same order, amount and currency; captured (authorized → capture)
  → settle(): lock payment, lock student; status captured; items active with periods; audit
◀─ { payment, membership }   (still pending if Razorpay hasn't captured yet: the page polls)
Webhook /api/v1/webhooks/razorpay (handles closed tabs, failures and refunds):
  → verify X-Razorpay-Signature over the raw body with the webhook secret
  → insert payment_events (provider, event_id) in the same transaction → same settle()
Cron /api/v1/internal/cron/billing: expiry and grace; re-reads stale pending, failed and cancelled
orders from Razorpay → same settle(); abandons checkouts after 24 hours.
```

Verify, webhook and cron all funnel into one idempotent `settle`. Whichever arrives first
activates the purchase, and the others do nothing. A Checkout success in the browser is never
treated as payment on its own.

### 5.3 Scheduled jobs (Vercel Cron, secret-protected)

- Generate upcoming class sessions from each batch's recurring schedule (rolling window, e.g. 4 weeks).
- Expire subscriptions and add-ons (built: `billing` cron, Phase 5). Send renewal reminders (7, 3 and 1 days before expiry; Phase 6).
- Send class reminders (e.g. 30 minutes before).
- Reconcile payments left pending, failed or cancelled against the Razorpay API (built: `billing` cron, Phase 5).

## 6. Branding system

- `packages/design-tokens` defines a Zod-validated `BrandConfig` (`name`, `logo` and optional `logoDark`, `primaryColor`, `secondaryColor`, `fontFamily`, plus optional tagline and support email).
- Values come from environment variables (`NEXT_PUBLIC_BRAND_*` on web, `EXPO_PUBLIC_BRAND_*` on mobile), are validated by each app's env module, and fall back to neutral placeholders ("Your Brand", a dashed "LOGO" mark, teal and sand colours, the system font stack). Web assets live in `apps/web/public/brand/`.
- `buildTheme()` turns brand colours into light and dark semantic tokens (shadcn names: `--primary`, `--primary-foreground`, `--secondary`, `--accent`, `--ring`…), choosing foregrounds for WCAG contrast. Text colours that fall short are mixed toward ink until they reach 4.5:1, and brand-coloured text uses the derived `primaryStrong` token (D-26). `auditContrast()` lists any pair below AA. The web root layout injects `toCssVariables(theme)`. Mobile reads the same tokens through `useAppTheme()`.
- Components use only semantic tokens (`bg-primary`, `text-foreground`). A lint rule in `apps/web` flags raw hex colour literals.
- When you supply the real assets, swapping them in is a config change, not a code change.

## 7. Cross-cutting concerns

| Concern       | Approach                                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Env/config    | Zod-validated env module per app. The build fails on missing or invalid secrets. Server secrets never use the `NEXT_PUBLIC_` prefix.                                                                                                    |
| Errors        | Typed `AppError(code)` in core; the HTTP status comes from the code (contracts). One JSON error envelope (API.md). No stack traces in responses.                                                                                        |
| Logging       | Every response carries a request id, and unexpected errors are logged with it. A structured JSON logger with PII redaction comes in Phase 3. Audit log table for critical actions.                                                      |
| Time          | All timestamps are stored in UTC (`timestamptz`). Each batch has an IANA timezone (default `Asia/Kolkata`). Times are rendered in the viewer's timezone.                                                                                |
| Money         | Integer minor units (paise) plus an ISO currency code. No floats.                                                                                                                                                                       |
| IDs           | UUID v4 primary keys from Postgres (D-31). Public routes never expose sequential ids.                                                                                                                                                   |
| Realtime      | Phase 3: long polling on `GET /batches/{id}/messages/updates` over the normal API, shared by web and mobile through `runGroupFeed` in `@repo/api-client` (D-36). Ably behind a `RealtimeProvider` interface is the upgrade path (D-07). |
| Files         | Private bucket. Uploads use short-lived presigned PUT URLs after an authz check. Downloads use short-lived presigned GET URLs.                                                                                                          |
| Accessibility | shadcn/Radix primitives, keyboard navigation in the classroom, captions-ready layout, WCAG AA contrast enforced by the theme builder.                                                                                                   |
| i18n          | English first. Strings go through a thin message layer so Hindi or other languages can be added later without refactoring.                                                                                                              |

## 8. Mobile architecture

- Expo SDK 58 with `expo-router` (routes in `apps/mobile/src/app`). The foundation was scaffolded in Phase 0 and exports iOS and Android bundles, so monorepo and Metro resolution problems surface early. Brand and store identifiers come from env through `app.config.ts`.
- Auth uses the same Better Auth server through bearer tokens, stored in `expo-secure-store`.
- All data goes through `@repo/api-client` (`apps/mobile/src/lib/api.ts`). Screens are presentation and state only.
- Code layout: `src/app` (routes only), `src/features/<feature>` (feature hooks and components, e.g. `features/system`), `src/components/ui` (the shared component kit: text, button, card, text field, status badge, states, screen), `src/lib` (api client, theme, user-facing error mapping).
- Each screen is built together with its real backend feature; there is no mobile development-data layer.
- Tests: Jest + jest-expo + React Native Testing Library next to the code; Maestro flows in `apps/mobile/.maestro` (D-28).
- LiveKit on mobile uses `@livekit/react-native` with its Expo config plugin. That needs a development build (EAS), not Expo Go.
- Payments on mobile use Razorpay's React Native SDK (`react-native-razorpay`) against the same quote, order, verify and payment endpoints (D-49). App-store policy on digital subscriptions remains a review risk (D-10).
- Push notifications use Expo Notifications (D-27): the app registers its token after sign-in, the server binds it to the session (`push_tokens`) and pushes from a notification outbox; taps open the notification's `path` after an allow-list check.
- Navigation: a signed-in stack over tabs (Home, Classes, Groups, Membership for students, Profile), with class, group, batch, payment, plans, attendance, notifications and profile-edit screens pushed on top. Links from the web, emails and notifications are mapped to these routes by `src/app/+native-intent.tsx` and `src/lib/links.ts` (D-47).
- Native projects are generated from `app.config.ts` by `expo prebuild` or EAS and are not committed (D-46).
