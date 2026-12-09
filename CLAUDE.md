# CLAUDE.md

Guidance for AI coding agents (and humans) working in this repository.

## What this is

A subscription-based online yoga classroom platform: a Next.js web app and REST API, plus an Expo
mobile app, sharing TypeScript contracts. Read these before making changes:

- `docs/ARCHITECTURE.md`: layout, layers, request flows
- `docs/BUSINESS-RULES.md`: roles, subscriptions, entitlements, classroom modes
- `docs/DECISIONS.md`: accepted technical decisions and open business decisions
- `docs/ROADMAP.md`: current phase and its exit criteria
- `apps/web/AGENTS.md`: Next.js 16 is newer than most training data. Read the bundled docs in `node_modules/next/dist/docs/` before using a Next.js API.

## Commands

```bash
pnpm install          # install all workspaces
pnpm dev:web          # Next.js on :3000
pnpm dev:mobile       # Expo dev server
pnpm quality          # typecheck + lint + test (Vitest + mobile Jest) + format check; run before finishing any task (`pnpm check` is an alias)
pnpm test:e2e         # Maestro flows (apps/mobile/.maestro); needs Maestro and a running simulator/emulator
pnpm build:web        # next build
pnpm build:mobile     # expo export (iOS + Android bundles)
pnpm db:setup         # migrate + seed the local database (PGlite in apps/web/.data unless DATABASE_URL is set); stop dev:web first
pnpm db:generate      # new SQL migration after a schema change in packages/db/src/schema (review it)
```

## Non-negotiable rules

1. **Work in phases.** Finish the current roadmap phase, run the phase gate (`pnpm quality`, builds, security review, docs), report, and wait for approval before starting the next phase.
2. **Business logic lives in shared server code** (`packages/core`), never in React components, Expo screens or route handlers. Route handlers only parse input, resolve auth, call a service and serialize the result.
3. **One API for web and mobile.** Every capability is exposed under `/api/v1` with request and response schemas in `packages/contracts`. The mobile app calls the backend only through `@repo/api-client`, and never imports `core` or `db`.
4. **Never trust the client** for roles, subscription status, entitlements, prices or classroom permissions. Recompute them on the server.
5. **Branding is configuration.** Never hard-code the brand name, logo, colours or fonts. Use `@repo/design-tokens` (web: `@/lib/brand`; mobile: `@/lib/theme`) and semantic classes (`bg-primary`). Raw hex colours in web app code fail lint.
6. **Validate everything with Zod.** Request input, responses, env vars (`createEnv` from `@repo/validation`) and webhook payloads.
7. **Secrets:** never in `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*`, never committed, never pasted into chat. Use test or development credentials only. Server env goes in `apps/web/src/env/server.ts` (guarded by `server-only`).
8. **Database safety:** generate and review migrations (`drizzle-kit generate`). Never use `drizzle-kit push` against shared databases. Never run destructive SQL or delete data without explicit approval.
9. **Dependencies:** add one only when it is clearly needed. Respect the pnpm supply-chain policy (don't add `minimumReleaseAgeExclude`). Keep shared versions in the `catalog:` in `pnpm-workspace.yaml`. Expo-managed packages are installed with `pnpm exec expo install <pkg>` from `apps/mobile`.
10. **Keep web and mobile build configs separate.** Each app owns its `tsconfig.json`, ESLint config and env module. Shared packages stay platform-agnostic (no `next`, `react-native` or `expo` imports).

## Code conventions

- TypeScript strict mode with `noUncheckedIndexedAccess`. Use `import type` for type-only imports.
- Shared packages export TypeScript source through `exports: { ".": "./src/index.ts" }`. Import them only through that entry (`@repo/contracts`, not `@repo/contracts/src/...`).
- API responses use `{ data }` or `{ error: { code, message, requestId, details? } }`. Error codes are a stable enum in `packages/contracts/src/errors.ts`.
- Money in integer minor units (paise). Timestamps in UTC (`timestamptz`), rendered in the viewer's time zone.
- Tests sit next to the code (`*.test.ts`) and run with Vitest. Add tests for every rule in shared packages.
- Formatting comes from Prettier (`pnpm format`). Don't hand-format.
- Mobile: routes in `apps/mobile/src/app`, feature code in `src/features/<feature>`, the component kit in `src/components/ui`. Mobile tests use Jest + jest-expo + React Native Testing Library 14 (`await render(...)`); mock `@/lib/api`, not `fetch`.
- Brand colour on text or icons uses `primaryStrong` (`text-primary-strong` on web); `primary` is for fills only. Contrast is enforced by `auditContrast` tests.

## Gotchas

- `nodeLinker: hoisted` is required by React Native / Metro. Don't switch to the isolated linker.
- ESLint 10 needs `settings.react.version` set explicitly for `eslint-plugin-react` (already configured in both apps).
- Next.js has `cacheComponents` on: route handlers that must run per request call `await connection()`. Read request data (`headers()`) before touching the core, so prerendering never builds it. Pages under the role-area gates export `instant = false`.
- The web app keeps one core instance per dev-server process (`src/server/core.ts`): restart `pnpm dev:web` after editing `packages/core` or `packages/db`. PGlite allows one process per data folder.
- Seeded dev accounts and where their password lives: docs/DEVELOPMENT.md. Don't paste the password into chat or other docs.
- Expo Router routes live in `apps/mobile/src/app`. Metro port 8081 may be taken by another local project; use `--port 8090`.
- Mobile typed routes come from `pnpm --filter mobile typegen` (`expo customize tsconfig.json`); `typecheck` runs it. TypeScript 6 loads no `@types` by default, so the mobile tsconfig lists `"types": ["jest"]`.
- Never claim a test passed unless it ran. Maestro isn't run in CI; say so when reporting.
