# `todos/`

The API half of the Todos example: a CRUD resource whose requests and responses are defined once, in `@repo/contracts`. Copy this folder when you add a feature ([Adding a Feature](../../../../docs/adding-a-feature.md)).

## Files

| File                    | What it does                                                                     |
| ----------------------- | -------------------------------------------------------------------------------- |
| `todos.module.ts`       | Registers the controller and service. `AppModule` imports it                     |
| `todos.controller.ts`   | Routes, and the contract schema for each input and response                      |
| `todos.service.ts`      | Drizzle queries, and turning a database row into the contract's `Todo`           |
| `todos.factory.ts`      | `createMockTodoRecord()`, a database row for tests                               |
| `todos.service.spec.ts` | Real SQL against an in-memory Postgres (PGlite) with the real migrations         |
| `todos.http.spec.ts`    | Real HTTP through the app's pipe, interceptor and filter, with a stubbed service |

Outside this folder: the schemas in `packages/contracts/src/todos.ts`, the table in `packages/db/src/schema.ts`, and the app-wide pipe, interceptor and filter in `../common/global-providers.ts`.

## Data flow

```text
request ─► validation pipe (contract schema) ─► controller ─► service ─► Drizzle ─► Postgres
              │ fails: 400                                       │
              ▼                                                  ▼ row
        AllExceptionsFilter ◄── 404 / 500 ── serializer (response schema) ◄── toTodo()
```

[Request trace](../../../../concepts/request-trace.md) follows one request through every file, browser included.

## Key code

### The schema sits on the parameter

From `todos.controller.ts`:

```ts
  @Post()
  @SerializeOptions({ schema: TodoResponseSchema })
  async create(
    @Body({ schema: CreateTodoRequestSchema }) body: CreateTodoRequest,
  ): Promise<TodoResponse> {
```

There are no DTO classes. The global pipe validates `body` against `CreateTodoRequestSchema` and hands the handler the _parsed_ value, so the title is already trimmed and unknown keys are gone. `@SerializeOptions` does the same on the way out, which means a field added to the database row never leaks unless the response schema declares it.

### Rows become contract objects in one place

From `todos.service.ts`:

```ts
  private toTodo(record: TodoRecord): Todo {
    return {
      id: record.id,
      // ...
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
```

Drizzle returns `Date` objects, and the contract says `z.iso.datetime()` strings. Every method returns through `toTodo()`, so the conversion can't be forgotten in one of them.

### Tests run real SQL, with no Docker

From `todos.service.spec.ts`:

```ts
beforeAll(async () => {
  testDb = await createTestDb();
  service = new TodosService(testDb.db);
});
// ...
beforeEach(async () => {
  await testDb.reset();
});
```

`createTestDb()` from `@repo/db/testing` starts PGlite in memory and applies the migrations, so the test checks the same SQL production runs. The service is built by hand: no Nest module is needed to test a query. [Testing](../../../../docs/testing.md) covers how to run the suites.

## Not obvious from the code

- **The pipe skips any input without a schema.** `@Body() body` would reach the handler unchecked. `../common/validation/route-schemas.spec.ts` walks every controller in `AppModule` and fails on such a parameter. `ParseUUIDPipe` on `:id` counts as validation.
- **An empty description is stored as `null`.** The contract allows `''` on create, and the service turns it into `null`, so the database has one way to say "none".
- **A response that breaks its schema is a 500, not a leak.** If the service returned a bad `id`, the serializer would throw and the client would see `Internal server error`. `todos.http.spec.ts` proves it.
- **The HTTP test doesn't touch a database, and the service test doesn't touch HTTP.** Each layer is tested where its logic lives, and `apps/e2e` checks them together.
- **The queries stay in the service.** There is no repository: see rule 6 in [AGENTS.md](../../../../AGENTS.md).

## Try it

1. In `todos.controller.ts`, change `create()`'s parameter to `@Body() body: CreateTodoRequest`. Predict which test fails, and why, then run `pnpm --filter @repo/api test`. Undo it.
2. In `packages/contracts/src/todos.ts`, change the create schema's title to `.max(5)`. Predict what `POST /todos` with `{"title": "Buy milk"}` returns, then run `pnpm --filter @repo/contracts build` and `pnpm --filter @repo/api test`. Undo it.

## Related

- [Architecture](../../../../docs/architecture.md#contract-first-validation-flow): the validation pipe, serializer and error filter, app-wide.
- [Start here](../../../../concepts/README.md): what to read, in order.
