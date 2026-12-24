# AGENTS.md

Guidelines for coding agents and contributors working in this monorepo.

## Workspace Layout

- `packages/typescript-config` (`@repo/typescript-config`): Shared `base.json`, `node.json`, and `react-app.json`.
- `packages/contracts` (`@repo/contracts`): Zod v4 schemas and inferred TypeScript types only. Zero DB or framework dependencies.
- `packages/db` (`@repo/db`): Drizzle ORM schema, client factory, SQL migrations, and `@repo/db/testing` (`createTestDb()`, an in-memory PGlite for tests).
- `apps/api` (`@repo/api`): NestJS 12 REST API (`nestjs-pino`, `helmet`, Vitest 4; validation via NestJS's built-in Standard Schema support).
- `apps/web` (`@repo/web`): TanStack Start (Vite 8, React 19, TanStack Router, TanStack Query, TanStack Form, Tailwind CSS v4, `ky`).
- `apps/e2e` (`@repo/e2e`): Playwright E2E and API contract test suite.

## Strict Architectural Rules

1. **ESM everywhere:** All workspaces use `"type": "module"`.
2. **`.js` extensions in `NodeNext`:** Always use `.js` extensions on relative imports in `packages/contracts`, `packages/db`, `apps/api`, and `apps/e2e`.
3. **Dependency boundaries:**
   - `apps/web` MUST ONLY import `@repo/contracts` — never `@repo/db` or server-only packages.
   - `packages/contracts` MUST NOT import Drizzle, NestJS, or React.
4. **Contract-first validation:**
   - Define request/response/error schemas in `@repo/contracts` using Zod v4 (`z.uuid()`, `z.iso.datetime()`).
   - In `apps/api`, pass contract schemas straight to the param decorators (`@Body({ schema: CreateTodoRequestSchema }) body: CreateTodoRequest`, same for `@Query`/`@Param`) and declare each handler's response with `@SerializeOptions({ schema: TodoResponseSchema })`. Type params and returns with the contracts' `z.infer` types; there are no DTO classes.
   - Every `@Body`/`@Query`/`@Param` needs a `schema` or a param-level pipe (e.g. `ParseUUIDPipe`): the global pipe skips params without one, and `src/common/validation/route-schemas.spec.ts` fails on any that slip through.
   - In `apps/web`, put API calls in `src/api/<entity>.ts` using the shared ky instance from `src/api/client.ts`, and parse every response with its `@repo/contracts` schema.
5. **NestJS DI & Testing:**
   - Do NOT use `import type` for classes injected in NestJS constructors (`emitDecoratorMetadata` needs the runtime class reference).
   - Co-locate unit tests (`*.spec.ts`) and test data factories (`*.factory.ts`) inside each feature folder (both are excluded from `dist/` by `tsconfig.build.json`).
6. **Data access (`apps/api`):**
   - Drizzle queries live in the feature's service (`<feature>.service.ts`). Do NOT add a repository that only forwards one call per method: Drizzle is already a typed query API, so it would be a renamed copy.
   - Extract a `<feature>.repository.ts` (an `@Injectable()` class in the same feature folder, injected like any provider) only when more than one service needs the same query or write, or when a service also coordinates other systems (queues, workflows, storage, other services) and moving its SQL out makes that flow readable.
   - A write with rules (allowed status transitions, a guarded `UPDATE … WHERE`) is owned by one function. Never copy a guarded query into a second place: once a second caller needs it, move it into a repository.
   - Test SQL against PGlite with the real migrations, because the SQL is often the logic (guards, constraints). Do NOT mock Drizzle or a repository to test queries.
7. **TypeScript 7 toolchain:**
   - `apps/api` builds with plain `tsc`. Do NOT add `@nestjs/cli` or `nest build`/`nest start`: the Nest CLI needs the TypeScript JS API, which TypeScript 7 does not ship.
   - `@types/*` are not auto-included. When a workspace needs Node (or other) globals, add them to that workspace's `compilerOptions.types`, not to the shared presets.
8. **Web app layout (`apps/web/src`):**
   - The app runs TanStack Start in SPA mode (no SSR, no server functions). Read config from `import.meta.env.VITE_*` via `lib/config.ts`, never `process.env`.
   - `router.tsx` is the only file at the `src` root (the TanStack Start entry). Everything else lives in a folder.
   - `api/`: API calls and query options. `lib/`: `config.ts` (env/config), `utils.ts` (`cn`), `helpers.ts` (reusable helpers).
   - `pages/`: file-based routes, one folder per page (`pages/todos/index.tsx`). Page-only code goes in that page's `components/`, `hooks/` or `lib/`, which the route generator ignores.
   - `components/`: components shared across pages. `components/ui/` holds shadcn primitives and `components/layouts/` the app shell.
   - `styles/globals.css` holds Tailwind and the shadcn theme; `generated/routeTree.gen.ts` is generated, never edit it.

## Docs

Keep each fact in one place and link to it. Check docs against the code when you change either.

- `docs/`: running the project, plus a few high-level dev docs. Commands only, no source code.
- `concepts/`: the ideas, readable without the code. `concepts/README.md` is the start page (reading order, rebuild exercises); each page ends with questions whose answers are in `<details>`. No source code; a short made-up example goes in a fence labelled `illustration`.
- `README.md` in each main feature folder (example: `apps/api/src/todos/README.md`): files, data flow, key code, what's not obvious, and a "Try it". All source snippets live here, about 100 lines per README.
- Put a line like ``From `todos.service.ts`:`` (relative to the README, or from the repo root) before each snippet. A snippet must match its file as one continuous run of lines; mark a skipped part with `// ...`. `pnpm turbo docs:check` fails on a stale snippet, code in `docs/` or `concepts/`, or a broken link or anchor.

## Verification Commands

Run from the repository root before finishing any change:

```bash
pnpm turbo build
pnpm turbo typecheck
pnpm turbo lint
pnpm turbo format:check
pnpm turbo docs:check
pnpm turbo test
```

For schema changes:

```bash
pnpm db:generate
pnpm db:migrate
```
