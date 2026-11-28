# AGENTS.md

## Database schema source of truth

- Canonical Video HUB schema narrative: `docs/schemas.md`
- Canonical Video HUB ER diagram: `docs/er-diagram.html`
- Video HUB ER canvas: https://cursor.com/canvas/store-5494e328-74ce-403b-8282-d28e0ac543d8/bba2bd05-2831-4289-8d1b-07923da3ea2c
- Video HUB product docs store: `/cursor/stores/bc-192b39d4-b5e6-4c05-b75c-95a863056d04/` (local AgentStores mirror: `/Users/leo/Library/Application Support/Cursor/AgentStores/cursor_agent_stores/bc-192b39d4-b5e6-4c05-b75c-95a863056d04/files/`)
  - Billing + creator publish path: `docs/billing-and-publish.md`
- Implement database tables, columns, types, defaults, uniqueness, and cascade rules exactly as written in `docs/schemas.md`.
- Do not invent, extend, rename, or omit entities or fields. Do not create any database schema for entities or columns that are not present in that document.
- Purchase and series-commerce product rules (live series membership entitlement, dual visibility gate) follow `docs/schemas.md`; buyer-facing purchase copy lives at `apps/hub/src/app/terms/purchases/page.tsx`. Product docs beyond the companion schema narrative live in the Video HUB Context store above.

## Git

- Do not auto commit. Never run `git add`, `git commit`, or any other mutating git command unless the user has explicitly stated that changes should be committed.
- Before every commit on the current branch, pull the latest changes from its base branch into the current branch (use the PR base branch, or the repository default branch if no PR exists). Resolve any conflicts before running checks and committing.
- After making changes, and before committing, run `npm run check` (lint, typecheck, test, and build) and confirm it passes end to end. If it fails, fix the errors or abort — never commit with a failing check.

## Shared functions

- When a function is used by multiple files, move it to a `utils/` directory if it is synchronous, or a `helpers/` directory if it is asynchronous.

## Class layout

- Keep private methods at the bottom of each class, after the constructor and all public methods.

## Control flow

- Prefer exhaustive `switch` statements when branching on enums or finite literal unions. Handle each value with an explicit `case` rather than a chain of equality checks; do not add a `default` branch.

## Function arguments

- Assign argument values to named constants before passing them to functions. Plain string literals and simple string-valued references, including `process.env` lookups, may be passed directly; do not create a variable solely to pass a string. For example, use `ensureString(process.env.IMAGE_API_KEY, 'IMAGE_API_KEY')`. For other values, pass named constants instead of inline expressions, object or array literals, nested calls, or awaited calls. For example, use `const result = await request(); const parsed = ResultSchema.parse(result)` instead of `ResultSchema.parse(await request())`. SQL queries are an exception: inline function calls used to construct a query are allowed, such as `.where(and(eq(table.id, id), eq(table.userId, userId)))`. Zod schema definitions are also an exception: inline values, object and array literals, and nested schema calls are allowed, such as `z.object({ name: z.string() })` and `Schema.pick({ id: true })`. Continue using named schemas when parsing application data.
- Functions, methods, and constructors may take at most two positional parameters (for example `fn(a: A, b: B)`). One or two values must stay positional — do not wrap them in a single-parameter object (ESLint `companion/parameter-object-style` / `preferPositional`). When three or more values are needed, take a single typed parameter object.
- For three or four object fields, declare the parameter type inline on the parameter (for example `fn({ a, b, c, d }: { a: A; b: B; c: C; d: D })`). For five or more fields, declare a separate named type immediately above the function, or above the class for methods and constructors, in the same file when it is local to that file. If the parameter type is shared across files, move it into the appropriate category file under `types/`, reusing an existing file when available.

## Types and validation

- Always declare explicit return types for functions and methods, including arrow functions and callbacks. Do not rely on inferred return types. Use `void` when no value is returned and `Promise<void>` for async functions that return no value.
- Define Zod schemas and inferred result types in category files under `types/`. Reuse an existing category file before creating a new one. Application code must import named schemas to parse results; do not construct inline schemas such as `z.object(...).parse(...)`. Keep response normalization in the corresponding schema file.
- Name each type inferred from a Zod schema by removing only the `Schema` suffix from the schema's name. For example, use `export type UpdateUserBody = z.infer<typeof UpdateUserBodySchema>`, not `export type UserProfileUpdate = z.infer<typeof UpdateUserBodySchema>`. Do not substitute a different name for the inferred type.
- When a function takes a Zod enum, pass the enum value. Do not pass `Schema.enum.member`. For example, use `kind: 'image'`, not `kind: UploadKindSchema.enum.image`. Branch on those same values in a `switch`.
- Use `List<T>` from `@companion/shared/schema` for every paginated value: parameters, locals, and return types. Do not declare a separate page type. A list is `{ limit, offset, data }`.

## Server versions and migrations

- Use `apps/backend/package.json` as the source of truth for the server version and expose it through `/healthz`.
- While the server version is below `0.1.0`, maintain one baseline migration, `apps/backend/db/migrations/0000_Init.sql`, with one matching Drizzle snapshot and journal entry. Regenerate the baseline when the schema changes rather than adding incremental migrations. Applying a changed baseline to an existing development database requires an explicitly authorized reset; never reset data automatically.
- Starting with server version `0.1.0`, preserve applied migrations and add new forward migrations for schema changes.
- Before finalizing a PR, always reconcile all migration files added in that PR into one migration file, with one matching Drizzle snapshot and journal entry. Fold follow-up schema changes into that PR’s existing migration; do not modify migrations from earlier PRs.
- Preserve custom SQL guards when regenerating the baseline; Drizzle does not generate application-specific triggers.

## Environment configuration

- Do not open, read, or display local `.env` files directly. Use `.env.example` and the configuration code to understand available settings. Normal application and verification commands may load environment configuration internally, but must never print secret values. Keep secrets out of tool output, logs, documentation, commits, and responses; report variable names and verification results instead.
