# Cleanup checklist

What a careful reviewer looks for, grouped by category. Each item has a note on when it's *not* a problem, because false positives are what make an audit useless.

Use the category names in the headings when you label findings.

## Contents
1. Correctness risks
2. Security
3. Dead code
4. Duplication
5. Inconsistency
6. Structure and design smells
7. Unusual or surprising patterns
8. Types and contracts
9. Error handling and logging
10. Performance smells
11. Leftovers and hygiene
12. Config, dependencies and build
13. Tests
14. Stack-specific notes

---

## 1. Correctness risks
- Logic that has drifted between copies: two versions of the same calculation that now give different answers.
- Values used before checking for null/undefined/empty on a path that can really reach them.
- Off-by-one, inclusive/exclusive range mix-ups, wrong comparison operator, `==` vs `===` in JS.
- Async mistakes: missing `await`, floating promises, `forEach` with an async callback, unhandled rejections, read-modify-write races.
- Mutating shared state or function arguments that callers don't expect to change.
- Time and number handling: timezone-naive dates, floating-point money, unit mix-ups (ms vs s, cm vs in).
- Conditions that are always true or always false, unreachable `else` branches.

*Not a problem:* defensive checks that look redundant but guard a real external boundary.

## 2. Security
- Secrets, tokens or credentials committed in code or config.
- User input reaching SQL, shell commands, file paths, `eval`, HTML (`dangerouslySetInnerHTML`, `innerHTML`) or redirects without validation.
- Auth or permission checks on most routes/actions but missing on one.
- Server-only values or code that can end up in a client bundle.
- Overly broad CORS, disabled TLS verification, permissive file permissions.

*Not a problem:* public keys meant to be public (publishable API keys, analytics IDs). Say so if you checked.

## 3. Dead code
- Files, components, functions, exports, types, routes or CSS classes nothing references.
- Feature flags that are permanently on or off, and the branch that can never run.
- Commented-out blocks of code.
- Parameters that are never read, return values nobody uses, variables assigned and never read.
- Dependencies in the manifest that nothing imports.

*Before calling it dead,* check: dynamic imports, string lookups, framework file conventions, config files, scripts, tests, docs and public API surface (a library's exports may be used by consumers outside the repo).

## 4. Duplication
- The same business rule or calculation implemented in more than one place.
- Copy-pasted components or functions that differ by a value or two (could take a parameter).
- Repeated fetch/query/validation boilerplate that a helper already exists for, or obviously should.
- Constants and magic values repeated across files (same URL, limit, regex, list of options).
- Types or schemas defined twice that should be derived from one source (for example a DB schema and a hand-written type for the same row).

*Not a problem:* small similar snippets in unrelated contexts where a shared helper would couple things that change for different reasons. Three short lines repeated twice usually isn't worth a finding.

## 5. Inconsistency
- The same job done different ways: some routes validate with a schema library and others by hand; some components fetch in the server and others in effects; two date libraries.
- Naming drift: `getUser`/`fetchUser`/`loadUser` for the same kind of operation; mixed casing in file names; plural vs singular folders.
- Error handling that varies by file for no reason.
- Mixed module styles, export styles (default vs named) or async styles (callbacks, `.then`, `await`) without a reason.
- Code that ignores a helper, component or util the project already has.

*Always name the pattern to align with* (the majority pattern, or the one the project docs require). If there's no clear winner, the finding is "pick one", and say which you'd pick and why.

## 6. Structure and design smells
- God files or functions doing several unrelated jobs; very long functions with deep nesting.
- Long parameter lists, boolean flags that switch a function between two behaviors.
- Business logic inside UI components or route handlers that belongs in a module of its own.
- Leaky abstractions: callers reaching into internals, or a wrapper that adds nothing.
- Circular imports, or a "utils" file that has become a dumping ground.
- Premature abstraction: interfaces, factories or generics with exactly one user.

*Not a problem:* a long file that's long because it's a flat list of simple, related things (route table, config, constants).

## 7. Unusual or surprising patterns
- Code that works but would make a reviewer stop and ask "why?": clever one-liners, reimplementing what the standard library or an existing dependency already does, unusual control flow (exceptions for control flow, `setTimeout(…, 0)` to fix ordering).
- Suppressed warnings (`// @ts-ignore`, `eslint-disable`, `# type: ignore`, `as any`, `!` non-null assertions) without a comment explaining why.
- Workarounds whose reason is gone (the bug or version they worked around was fixed).
- Names that don't match behavior.

## 8. Types and contracts
- `any`, untyped parameters or loose `Record<string, any>` where the rest of the code is typed.
- Casts that hide a real mismatch.
- Optional fields that are actually always present (or vice versa).
- Return types that mix shapes (`T | null | undefined | false`) without need.
- External data (API responses, form input, env vars) used without parsing or validation.

## 9. Error handling and logging
- Empty `catch` blocks, or catch-and-log that continues as if nothing happened when the caller needed to know.
- Errors caught and rethrown as a generic error, losing the cause.
- User-facing paths with no error state.
- Inconsistent logging: `console.log` in production code, logs that leak secrets or personal data, no logging on the paths that fail.

## 10. Performance smells
Flag only what plausibly matters at this project's scale.
- N+1 queries, queries inside loops, fetching whole tables to filter in memory.
- Repeated expensive work that could be computed once.
- Unbounded lists, missing pagination, missing indexes on columns used in lookups.
- Large client bundles from importing heavy libraries for one small function.

## 11. Leftovers and hygiene
- Debug output (`console.log`, `print`, `debugger`), test-only code paths in production code.
- TODO/FIXME/HACK comments: group them, and flag the ones that point at a real unresolved risk.
- Stale comments that describe what the code used to do.
- Placeholder text, lorem ipsum, hard-coded test data or emails in the app.
- Files that shouldn't be committed (build output, `.env`, editor files, large binaries).

## 12. Config, dependencies and build
- Hard-coded values that differ between environments and should be config.
- Env vars read in many places without one validated source.
- Duplicate or overlapping dependencies (two HTTP clients, two date libraries), deps in the wrong section (runtime vs dev).
- Scripts in `package.json` (or equivalent) that are broken or reference files that no longer exist.
- Lint, type-check or formatter settings that are weakened in ways that hide real problems.

## 13. Tests
- Important logic (money, auth, data transforms) with no tests.
- Tests that can't fail: no assertions, assertions on mocks only, snapshot tests nobody reads.
- Skipped or `.only` tests left in.
- Tests tightly coupled to implementation details so every refactor breaks them.

*Calibrate to the project:* an early prototype with no test suite gets one finding ("no tests around X, Y"), not one per file.

## 14. Stack-specific notes
Use the ones that match the repo.

**TypeScript / React / Next.js**
- `useEffect` used to derive state that could be computed during render; effects with missing or excessive dependencies.
- `"use client"` higher in the tree than it needs to be, pulling server-safe code into the client bundle.
- Data fetching in client components when the page could fetch on the server.
- Server actions or route handlers without input validation or auth checks.
- Keys from array index on lists that reorder.
- Mixed styling approaches (Tailwind plus inline styles plus CSS modules) without a reason.

**Databases / ORMs (Drizzle, Prisma, SQLAlchemy, etc.)**
- Raw SQL string building where the ORM's parameterized API exists.
- Schema and migrations out of sync; types hand-written instead of inferred from the schema.
- Multi-step writes without a transaction.

**Python**
- Mutable default arguments, bare `except:`, broad `except Exception` that swallows.
- `import *`, module-level side effects on import.

**Go**
- Ignored errors (`_ =`), goroutines without cancellation, `panic` in library code.
