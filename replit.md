# ArtBlendr

## Overview

ArtBlendr is a collaborative digital art platform where users can create artwork using a canvas editor, discover other users' art through a swipe/browse interface, send collaboration requests (similar to matching), and work together in real-time collaboration rooms. The app features a social layer with friends, notifications, and messaging.

The stack is a full-stack TypeScript monorepo: React frontend with Vite, Express backend, PostgreSQL database with Drizzle ORM, Socket.IO for real-time collaboration, and Replit Auth for authentication.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Monorepo Structure
- `client/` — React frontend (Vite, TypeScript)
- `server/` — Express backend (TypeScript, runs via tsx)
- `shared/` — Shared types, schemas, and route definitions used by both client and server
- `migrations/` — Drizzle migration files

### Frontend Architecture
- **Framework**: React with TypeScript, bundled by Vite
- **Routing**: Wouter (lightweight client-side router)
- **State Management**: TanStack React Query for server state; local React state for UI
- **UI Components**: shadcn/ui (new-york style) with Radix UI primitives, styled with Tailwind CSS
- **Canvas/Art Editor**: Konva + react-konva for the drawing canvas. Shapes are stored as JSON objects with types like rect, circle, and line
- **Animations**: Framer Motion for page transitions and swipe interactions
- **Real-time**: Socket.IO client for collaboration rooms and live canvas updates
- **Path aliases**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`

### Backend Architecture
- **Framework**: Express on Node.js, wrapped in an HTTP server for Socket.IO support
- **API Pattern**: RESTful JSON API under `/api/` prefix. Route definitions are shared between client and server via `shared/routes.ts`
- **Real-time**: Socket.IO server attached to the HTTP server for collaboration rooms (canvas sync, chat messages)
- **Authentication**: Replit OpenID Connect (OIDC) integration via Passport.js with session-based auth stored in PostgreSQL. Auth code lives in `server/replit_integrations/auth/`. This auth system only works on Replit — it will need to be replaced (e.g., with Firebase Auth) for deployment elsewhere like GitHub Pages
- **Session Store**: connect-pg-simple storing sessions in a `sessions` table in PostgreSQL
- **Build**: Custom build script (`script/build.ts`) that uses Vite for client and esbuild for server, outputting to `dist/`

### Database
- **Engine**: PostgreSQL (required, provisioned via Replit)
- **ORM**: Drizzle ORM with drizzle-zod for schema validation
- **Schema location**: `shared/schema.ts` and `shared/models/auth.ts`
- **Key tables**:
  - `users` — User profiles (managed by Replit Auth upsert flow)
  - `sessions` — Express session storage (required for Replit Auth)
  - `artworks` — Art pieces with Konva JSON content, owner reference, collab flag
  - `matches` — Collaboration requests between users (pending/accepted/rejected)
  - `collaboration_sessions` — Active collab rooms linked to artworks
  - `messages` — Chat messages within collaboration sessions
  - `friends` — Friend relationships between users (with status for pending/accepted)
  - `notifications` — User notifications for collab requests, likes, friend requests
- **Schema push**: Run `npm run db:push` (uses drizzle-kit push)

### Storage Layer
- `server/storage.ts` contains `DatabaseStorage` class implementing `IStorage` interface
- All database operations go through this storage abstraction
- Auth-specific storage is separate in `server/replit_integrations/auth/storage.ts`

### Key Pages
- `/` — Home page with art feed, swipe-to-discover interface, guest landing for unauthenticated users
- `/create` — Art editor for creating new artwork
- `/edit/:id` — Edit existing artwork
- `/inbox` — Collaboration requests, friend management, friend suggestions
- `/collab/:id` — Real-time collaboration room with shared canvas and chat

### Development
- `npm run dev` — Starts dev server with Vite HMR and Express
- `npm run build` — Builds client (Vite) and server (esbuild) to `dist/`
- `npm start` — Runs production build
- `npm run check` — TypeScript type checking
- `npm run db:push` — Push schema changes to database

## External Dependencies

### Database
- **PostgreSQL** — Primary database, connection via `DATABASE_URL` environment variable. Required for all data storage and session management.

### Authentication
- **Replit Auth (OpenID Connect)** — Handles user authentication via Replit's OIDC provider. Uses `ISSUER_URL`, `REPL_ID`, and `SESSION_SECRET` environment variables. Only works within the Replit environment.

### Real-time Communication
- **Socket.IO** — WebSocket-based real-time communication for collaboration rooms. Server and client both use Socket.IO. Handles canvas state sync (`draw-update`, `canvas-update`) and chat messages.

### Frontend Libraries
- **Konva / react-konva** — HTML5 Canvas library for the art editor
- **Framer Motion** — Animation library for UI transitions
- **shadcn/ui + Radix UI** — Component library foundation
- **TanStack React Query** — Server state management and caching
- **Wouter** — Client-side routing

### Build Tools
- **Vite** — Frontend bundler with HMR in development
- **esbuild** — Server bundler for production builds
- **Tailwind CSS** — Utility-first CSS framework
- **Drizzle Kit** — Database migration and schema push tool

### Replit-Specific Plugins (dev only)
- `@replit/vite-plugin-runtime-error-modal` — Error overlay
- `@replit/vite-plugin-cartographer` — Dev tooling
- `@replit/vite-plugin-dev-banner` — Development banner