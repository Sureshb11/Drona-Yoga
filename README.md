# Yoga Classroom Platform

> Working title for the repository only. The product name, logo, colours and font come from the
> brand configuration (`BRAND_NAME`, `BRAND_LOGO`, `BRAND_PRIMARY_COLOR`, `BRAND_SECONDARY_COLOR`,
> `BRAND_FONT`, read from `NEXT_PUBLIC_BRAND_*` / `EXPO_PUBLIC_BRAND_*`) and are never hard-coded
> in components.

A subscription-based platform for teaching yoga online. Instructors run batches, schedule classes,
teach live over video and talk to their students. Students subscribe, enroll in batches, join live
classes and chat in batch groups.

The current brand is **Drona Yoga**, an Android and iOS app, set through the `.env.example` files.

**Status:** Phase 0 (foundation) and Phase 1 (UI/UX on development data, built in the web app) are
complete. Phase 2 is in progress: the mobile foundation is done; next are the database and
authentication. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Quick start

Requirements: Node.js 22+ and pnpm (the version is pinned in `packageManager`).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local        # optional: brand overrides
cp apps/mobile/.env.example apps/mobile/.env.local  # optional: API URL, brand
pnpm dev:web      # http://localhost:3000
pnpm dev:mobile   # Expo dev server (scan the QR code or press i / a)
```

Before pushing, run `pnpm quality` (typecheck, lint, tests, format check). CI runs the same gate
plus both builds (`.github/workflows/ci.yml`). Details are in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Repository layout

```
apps/web               Next.js 16 (App Router), Tailwind CSS 4, shadcn/ui, /api/v1 route handlers
apps/mobile            Expo SDK 58 + expo-router, feature modules, Jest + RNTL, Maestro flows;
                       calls the backend only through @repo/api-client
packages/validation    Zod primitives and createEnv() (env validation for both apps)
packages/contracts     API contracts: enums, error codes, envelopes, endpoint schemas
packages/api-client    Typed fetch client for /api/v1 (cookie auth on web, bearer on mobile)
packages/design-tokens Brand config, placeholders, accessible theme tokens
docs/                  Architecture, business rules, database, API, security, decisions, roadmap
```

## Documentation

| Document                                         | What it covers                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)       | Setup, scripts, environment variables, checks, troubleshooting         |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)     | System design, monorepo layout, layers, key request flows              |
| [docs/BUSINESS-RULES.md](docs/BUSINESS-RULES.md) | Roles, subscriptions, entitlements, the three classroom modes, batches |
| [docs/DATABASE.md](docs/DATABASE.md)             | PostgreSQL schema outline and migration policy                         |
| [docs/API.md](docs/API.md)                       | REST v1 conventions and the planned endpoint catalogue                 |
| [docs/SECURITY.md](docs/SECURITY.md)             | Threat model and security controls                                     |
| [docs/DECISIONS.md](docs/DECISIONS.md)           | Architecture decision log, including open decisions                    |
| [docs/ROADMAP.md](docs/ROADMAP.md)               | Phased delivery plan with exit criteria                                |
| [CLAUDE.md](CLAUDE.md)                           | Working rules for AI-assisted development in this repo                 |
