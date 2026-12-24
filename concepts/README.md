# Start here

This starter is a TypeScript monorepo with one complete feature, Todos, built the way every later feature should be. The pages here explain the ideas without the code. Each feature's own README, next to its code, has the code.

## The idea: one contract, checked everywhere

A request's shape is written once, as a Zod schema in `packages/contracts`. Every other part reads that same schema instead of keeping its own copy:

- The **API** checks incoming requests against it, and runs its responses through it before they leave.
- The **web app** gets its TypeScript types from it, and parses every response with it.
- The **end-to-end tests** parse real responses with it, so drift between the API and its contract fails a test.

Without this, each layer has its own idea of what a todo looks like, and the gaps between them show up as bugs in production. Here a mismatch is a compile error or a failing test.

The rest follows from where each concern lives: the database package knows SQL, the API knows HTTP, the web app knows only the contracts. [Architecture](../docs/architecture.md) shows the boundaries and the build order.

## What to read, in order

1. [Request trace](./request-trace.md): one "create a todo" request through every file it touches.
2. [`apps/api/src/todos/`](../apps/api/src/todos/README.md): the API side in detail, with the key code and a "Try it".
3. [Architecture](../docs/architecture.md): the packages, what may import what, and the build order.
4. [Testing](../docs/testing.md): the three kinds of test and how to run them.
5. [Adding a Feature](../docs/adding-a-feature.md): the checklist for building your own.

Open these files alongside: `packages/contracts/src/todos.ts`, `apps/api/src/todos/todos.controller.ts`, `apps/web/src/api/todos.ts`, then `apps/e2e/tests/todos.spec.ts`.

## Rebuild exercises

1. **Add a field.** Give todos a `dueDate`. Start in the contract and let the compiler and the tests show you every place that has to change.
2. **Add a feature.** Build `tags` (a name and a colour) by following [Adding a Feature](../docs/adding-a-feature.md), without copying Todos files. Compare with Todos afterwards.
3. **Rebuild the slice.** Delete `apps/api/src/todos/` on a scratch branch, keep its two spec files, and write the controller and service until they pass.

## Questions

<details>
<summary>Why does the web app parse responses that the API has already checked?</summary>

The two are deployed separately. If an old web build talks to a newer API, or the other way round, parsing turns a silent wrong value into a clear error at the point where it arrives.

</details>

<details>
<summary>Why may <code>packages/contracts</code> not import Drizzle, NestJS or React?</summary>

Everything imports the contracts, the browser included. A database or server import there would pull server code into the web bundle, or make the contracts depend on one framework.

</details>

<details>
<summary>Where would you find out what fields a todo has?</summary>

In `packages/contracts/src/todos.ts`, and only there. The database table must agree with it, and the build and tests are what keep the two in step.

</details>
