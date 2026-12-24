# Request trace: creating a todo

What happens, file by file, when someone types "Buy milk" on the Todos page and presses Add. Open each file as you go. The code for the API steps is in the [todos README](../apps/api/src/todos/README.md).

## In the browser

1. **The form checks it first.** `apps/web/src/pages/todos/components/create-todo-form.tsx` validates the input with `TodoFormSchema` (`pages/todos/lib/todo-form-schema.ts`), which extends the contract's create schema. An empty title is caught here, before any request. An empty description is sent as "no description" rather than `''`.
2. **The API module sends it.** `apps/web/src/api/todos.ts` has `createTodo()`, which posts the body to `todos`. Its type comes from the contract, so the compiler rejects a misspelt field.
3. **One HTTP client for everything.** `apps/web/src/api/client.ts` is the shared `ky` instance. It adds the base URL from `VITE_API_URL` (read in `lib/config.ts`) and doesn't retry.

## In the API

4. **The server layers.** `apps/api/src/main.ts` added `helmet` and CORS. The browser and the API are on different origins, so the browser only sends the request because `CORS_ORIGIN` allows the web app's origin. The logger in `app.module.ts` gives the request an id and logs it.
5. **The validation pipe.** `apps/api/src/common/global-providers.ts` registers it for the whole app. It finds the schema on the `@Body` of `create()` in `todos/todos.controller.ts`, checks the body against `CreateTodoRequestSchema` from `packages/contracts/src/todos.ts`, and passes on the cleaned value: trimmed, unknown keys removed.
6. **The controller** calls the service and does nothing else.
7. **The service** (`todos/todos.service.ts`) inserts the row with Drizzle, using the `todos` table from `packages/db/src/schema.ts`. The database fills in the id, `completed` and both timestamps, and returns the new row.
8. **The row becomes a contract object.** `toTodo()` turns the dates into ISO strings.
9. **The serializer** (also in `global-providers.ts`) runs the result through the `TodoResponseSchema` named on the handler, so only declared fields leave. The response is `201` with `{ todo }`.

## Back in the browser

10. **The response is parsed.** `createTodo()` parses it with `TodoResponseSchema`. If the API ever sent another shape, this is where it would fail.
11. **The list refreshes.** The form's mutation invalidates the todos query, so TanStack Query fetches the list again and the page (`pages/todos/index.tsx`) shows the new todo.

## When it fails

- **A bad body** (an empty title that got past the form, a number for the title): the pipe in step 5 throws a `RequestValidationException`. `common/filters/all-exceptions.filter.ts` turns it into a `400` with the contract's `ApiErrorResponse` shape, whose `message` reads like `title: Title is required`.
- **Anything unexpected** (the database is down, a response breaks its schema): the same filter sends a `500` that says only `Internal server error`, and logs the real error with the request id.
- **In the browser**, `client.ts` reads the error body and puts its `message` on the thrown error, so the form can show it as it is.

## Questions

<details>
<summary>The form already rejects an empty title. Why does the API check again?</summary>

Anyone can call the API without the form: curl, another app, an old build. The browser check is for a quick message; the API check is the one that protects the data.

</details>

<details>
<summary>Who chooses the new todo's id and timestamps?</summary>

The database, through the column defaults in `packages/db/src/schema.ts`. The service only sends the title and description.

</details>

<details>
<summary>If you added a <code>secretNote</code> column to the table and forgot the contract, would the browser see it?</summary>

No. The serializer in step 9 removes any field the response schema doesn't declare.

</details>
