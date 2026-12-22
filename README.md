# MultiWatch (CrossLive)

A Chrome browser extension and backend service that integrates **Twitch** and **Kick** into one unified viewing experience inside Twitch.

> **Status:** Architecture foundation complete. Product features (Unified Following, Unified Chat, OAuth, and database models) are scaffolded as empty feature modules and not implemented yet.

## Monorepo Structure

```text
multiwatch/
├── apps/
│   ├── extension/                 # WXT + React + TypeScript + Tailwind CSS (Manifest V3)
│   │   ├── components/            # Shared UI components (PlatformBadge, barrel export)
│   │   ├── config/                # Typed environment access (env.ts)
│   │   ├── entrypoints/           # background.ts, content.tsx, popup/
│   │   ├── features/              # Feature-based modules
│   │   │   ├── auth/              # Account connection UI & state (stub)
│   │   │   ├── chat/              # Unified chat panel (stub)
│   │   │   ├── following/         # Unified following feed (stub)
│   │   │   └── matching/          # Streamer matching & linking (stub)
│   │   ├── services/
│   │   │   ├── api/               # Typed REST client (ApiClientError, apiClient)
│   │   │   ├── storage/           # Browser storage wrapper (stub)
│   │   │   └── ws/                # WebSocket URL / client helpers
│   │   ├── public/
│   │   └── wxt.config.ts
│   │
│   └── server/                    # Fastify + TypeScript + WebSockets + Drizzle ORM
│       ├── src/
│       │   ├── config/            # Zod-validated environment variables
│       │   ├── db/
│       │   │   ├── index.ts       # Pool & Drizzle db instance
│       │   │   └── schema/        # Table definitions barrel (index.ts)
│       │   ├── modules/           # Feature-based backend modules
│       │   │   ├── auth/          # OAuth & account linking (stub)
│       │   │   ├── chat/          # Unified chat relay (stub)
│       │   │   ├── following/     # Following aggregation (stub)
│       │   │   ├── health/        # GET /health endpoint
│       │   │   └── streamers/     # Streamer matching (stub)
│       │   ├── plugins/           # CORS, error-handler, WebSocket
│       │   ├── utils/             # AppError & standardized response helpers
│       │   ├── webhooks/          # Future platform webhook handlers
│       │   ├── app.ts
│       │   └── index.ts
│       ├── drizzle/               # Generated SQL migrations
│       └── drizzle.config.ts
│
├── packages/
│   └── shared/                    # Shared TypeScript types, Zod schemas, and utilities
│       └── src/
│           ├── types/             # api.ts, health.ts, platform.ts
│           ├── schemas/           # api.ts, health.ts, platform.ts
│           └── utils/             # platform.ts
│
├── package.json                   # npm workspaces & root scripts
├── tsconfig.base.json
├── eslint.config.mjs
└── .prettierrc
```

## Standardized API Responses

All REST endpoints return a consistent envelope defined in `@multiwatch/shared`:

**Success:**

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "multiwatch-server",
    "environment": "development"
  },
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

**Error:**

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route GET /unknown not found"
  },
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

Supported error codes: `VALIDATION_ERROR`, `NOT_FOUND`, `UNAUTHORIZED`, `FORBIDDEN`, `CONFLICT`, `INTERNAL_ERROR`.

The backend provides `AppError`, `sendSuccess()`, and `sendError()` in `apps/server/src/utils/http.ts`, and the extension consumes these envelopes via `apiClient` in `apps/extension/services/api/`.

## Prerequisites

- **Node.js** 20+ (tested with v22)
- **npm** 10+
- **PostgreSQL** 15+ (required when running database migrations)
- **Google Chrome** (for loading the unpacked extension)

## Installation

Install all workspace dependencies from the repository root:

```bash
npm install
```

Build the shared package so both the extension and server can consume it:

```bash
npm run build:shared
```

## Environment Configuration

Copy the example environment files and update values as needed:

```bash
cp apps/server/.env.example apps/server/.env
cp apps/extension/.env.example apps/extension/.env
```

### Server (`apps/server/.env`)

| Variable       | Description                                                               | Default                                                    |
| -------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `NODE_ENV`     | Runtime environment (`development`, `test`, `production`)                 | `development`                                              |
| `HOST`         | Interface the Fastify server binds to                                     | `0.0.0.0`                                                  |
| `PORT`         | Port the Fastify server listens on                                        | `3001`                                                     |
| `DATABASE_URL` | PostgreSQL connection string                                              | `postgresql://postgres:postgres@localhost:5432/multiwatch` |
| `CORS_ORIGINS` | Comma-separated allowed origins (`chrome-extension://` is allowed in dev) | `http://localhost:3000,http://localhost:5173`              |

### Extension (`apps/extension/.env`)

| Variable      | Description               | Default                  |
| ------------- | ------------------------- | ------------------------ |
| `WXT_API_URL` | Backend REST API base URL | `http://localhost:3001`  |
| `WXT_WS_URL`  | Backend WebSocket URL     | `ws://localhost:3001/ws` |

> Real `.env` files are excluded from Git. Never commit secrets.

## Development Commands

### Run individual apps

```bash
# Start the Fastify backend in watch mode (http://localhost:3001)
npm run dev:server

# Start the WXT extension in development mode (auto-opens Chrome)
npm run dev:extension
```

### Verify backend health

With the server running:

```bash
curl http://localhost:3001/health
```

### Build & package

```bash
# Build shared, server, and extension
npm run build

# Build individual workspaces
npm run build:shared
npm run build:server
npm run build:extension

# Create a Chrome distribution zip
npm run zip:extension
```

Load the built Chrome extension from `apps/extension/.output/chrome-mv3` via `chrome://extensions` with **Developer mode** enabled.

### Type checking, linting, and formatting

```bash
npm run typecheck
npm run lint
npm run lint:fix
npm run format
npm run format:check
```

### Database (Drizzle ORM + PostgreSQL)

Add table definition files under `apps/server/src/db/schema/` and re-export them from `apps/server/src/db/schema/index.ts`. Drizzle Kit is configured to read that barrel file.

```bash
npm run db:generate   # Generate SQL migrations from schema/
npm run db:migrate    # Apply pending migrations
npm run db:push       # Push schema changes directly (dev)
npm run db:studio     # Open Drizzle Studio
```

No product database models are defined yet.
