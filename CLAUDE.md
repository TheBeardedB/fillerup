# CLAUDE.md

Fillerup is a fuel economy and maintenance tracker. The design goal is always maintainability.

## Stack

- Next.js 14 App Router, TypeScript, Tailwind.
- NextAuth v4 with a shared identity layer: one `users` row, many provider rows in the `accounts` table.
- Sign-up is invite-only. Admins manage invites and users at `/admin`.
- Drizzle ORM on Postgres. Migrations live in `drizzle/`.
- Vitest, with tests colocated as `src/**/*.test.ts`.
- Railway hosts production. `npm start` runs the migrations before `next start`.

## Codebase rules

- Recalculate derived values with `recalcVehicleFillups(vehicleId, tx)` after any fill-up insert, import, edit or delete.
- Build absolute redirects from `NEXTAUTH_URL`. Behind the Railway proxy, `req.url` is `http://localhost:8080`.
- Build new UI from the primitives in `src/components/ui.tsx` and the Tailwind tokens.
- If `src/app/icon.svg` changes, regenerate the PNG icons from it.
- Set `TEST_DATABASE_URL` to a throwaway Postgres to run the DB-backed suites. Without it they skip.
- Run `npm run lint`, `npm run typecheck` and `npm test` before a push. CI runs them, then `npm run build`.
- Never push to `main`. A push to `main` deploys to production, and CI runs only on pull requests.
- Before a push, run `git rev-parse --abbrev-ref @{u}`. If a feature branch prints `origin/main`, run `git branch --unset-upstream`.

## Tools

- Use Graphify where possible, and use the available skills for each task.
- Use Graphify before grep. Ask the graph to:
  - find where a symbol, function or class is defined;
  - explain how something works, or where a behavior is handled;
  - find who calls a function, or what it calls;
  - show what a change affects and which tests cover it;
  - map a file's dependencies and dependents.
- Use grep or file reads for literal strings, comments, unindexed files, or a file you already located.

## Code quality

- Favor simple, explicit code over abstractions for hypothetical needs.
- Reduce hidden dependencies, coupling, duplicated logic and special cases.
- Follow the language idioms and the existing project conventions.
- Preserve intended behavior unless a change is explicitly required.
- Keep module boundaries clear and responsibilities focused.
- Remove obsolete code, unused dependencies and compatibility layers when safe.
- Name things clearly instead of explaining them in comments.
- Keep comments that explain a non-obvious decision, constraint or workaround.
- Test observable behavior and realistic failures, not implementation details.
- Add or update tests whenever behavior changes.
- Keep valuable regression coverage when you simplify a test suite.
- Refactor only what supports the requested work, in small verifiable steps.

## Pull requests

1. Ask before you push or open a PR.
2. Run `/pr-review-toolkit:review-pr` on the PR's current head commit.
3. If Graphify ran a review on that commit, read its findings too. Do not wait for one or ask for one.
4. If the Graphify connector shows fewer findings than its run, ask the person to paste the full list from the run page.
5. Triage every finding, including the unconfirmed ones. Fix the real ones and explain the rest.
6. Tell the person which reviews the PR got.
7. Call a PR ready to merge only after its findings are triaged.

## After a merge

1. Watch the Railway deploy until it finishes: project fill-er-up, environment production, service fillerup.
2. Confirm the deploy succeeded.
3. Check the deploy logs for errors.
4. Report the result. If the deploy failed, report the cause from the logs.

## Working with the person

The person is an experienced developer. Ask clarifying questions before you answer. Keep summaries simple.

### Writing replies

- Start each reply with the person's name.
- Put the answer in the first line. Give details only when asked.
- Report the result, the risks and what you need. Leave out how you worked.
- Put a risk or warning before the action it applies to.
- Put the decision you need from the person on the last line.
- Use the active voice and one thought per sentence.
- Keep an instruction under 21 words and a description under 26.
- Keep one topic per paragraph, with at most 6 sentences.
- Write steps as a numbered list of commands, one action per step.
- State the condition before the action: "If X, do Y."
- Call the same thing by the same word every time.
- Use plain words. Avoid idioms, jargon and more than three nouns in a row.
- Give exact numbers: "in 2 hours", not "soon".

## Plugin workflow

The routing rules live in `.claude/rules/plugin-workflow.md`. Claude loads them every session.
