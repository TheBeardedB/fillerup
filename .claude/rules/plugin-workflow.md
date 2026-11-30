# Plugin workflow

This project enables a fixed plugin set in `.claude/settings.json`.
These rules say which plugin handles which kind of request.
If a plugin below is not installed, skip its step and say so once.

## 1. Classify the request first

Pick one class before the first tool call. Then follow its route.

| Class | Signal | Route |
|---|---|---|
| Question | No file changes wanted | Answer directly. Use Context7 for library facts. |
| Small change | Under 30 changed lines, clear spec, 1 file | `ponytail` → edit → verify. Skip brainstorming and plans. |
| Feature | New behavior or more than 1 file | `superpowers:brainstorming` → `mattpocock-skills:grilling` → `superpowers:writing-plans` → `superpowers:test-driven-development` with `ponytail` |
| Spec or tickets | "Write a spec", "split into tickets" | Tell the user to type `/mattpocock-skills:to-spec` or `/mattpocock-skills:to-tickets`. Claude cannot invoke these skills. |
| Bug | Wrong output, failure, crash | `superpowers:systematic-debugging` → regression test → fix with `ponytail` |
| Slow code | Performance regression | `mattpocock-skills:diagnosing-bugs` |
| Refactor | Same behavior, better structure | `mattpocock-skills:codebase-design` → `ponytail` → `pr-review-toolkit:code-simplifier` agent |
| Domain terms | Naming, CONTEXT.md, ADRs | `mattpocock-skills:domain-modeling` |
| Design question | "Would this work?", throwaway try-out | `mattpocock-skills:prototype` |
| UI work | Pages, components, styles | `frontend-design` → check the page in a browser with Playwright |
| Review | "Review", "check my PR", before merge | `/pr-review-toolkit:review-pr` |
| Ship | "Commit", "push", "open a PR" | `/commit-commands:commit` or `/commit-commands:commit-push-pr`, with `humanizer` on the PR text |
| Prose | README, docs, release notes, PR or issue text | Write it, then run `humanizer` on it |
| Agent docs | CLAUDE.md, rules, skills | `mattpocock-skills:writing-for-agents` |

If the user names a skill or command, use it and skip classification.
If the class is unclear, choose the smaller route and state the choice in one line.

## 2. One owner per job

Some plugins overlap. Use only the owner below.

| Job | Owner | Do not use |
|---|---|---|
| Test-first work | `superpowers:test-driven-development` | `mattpocock-skills:tdd` |
| Bug diagnosis | `superpowers:systematic-debugging` | `mattpocock-skills:diagnosing-bugs`, except for slow code |
| Code review | `/pr-review-toolkit:review-pr` | `mattpocock-skills:code-review` |
| Library research | Context7 | `mattpocock-skills:research`, unless the user asks for a research file |

## 3. How to write code

Use `ponytail` for every code change: the smallest complete change.
Ponytail limits how much code you write. It never skips tests, callers or verification.
If a plan from `superpowers:writing-plans` asks for more than the task needs, ponytail wins.

## 4. Library and API facts

1. Use Context7 before you write code against a third-party library.
2. Resolve the library ID, then fetch docs for the installed version.
3. If Context7 has no entry, read the library source in the dependency folder.

Never write an API call from memory when its version matters.

## 5. Code navigation

1. Use Graphify first, as CLAUDE.md says.
2. Use the LSP tools for type errors, and for definitions or references Graphify does not cover.
3. If the LSP server is missing, fall back to grep and say so once.

## 6. Before you report "done"

1. Run the project's tests, linter and type checker.
2. Apply `superpowers:verification-before-completion`: show the command and its result.
3. If the change touches auth, input parsing, SQL, shell calls or secrets, run `/security-review`.

The security-guidance plugin also reviews edits and commits in the background.
Address its findings before you continue. Do not silence it.

## 7. Ship

1. Commit when the user asks, or at a checkpoint in work the user started.
   A checkpoint is a finished plan task, or a self-contained step, with its tests passing.
   Commit each checkpoint on its own, on a feature branch, and say so in the reply.
   Push only after the user agrees.
2. If the current branch is the default branch, create a branch first.
3. Review the PR as the "Pull requests" steps in CLAUDE.md say.
4. Run `humanizer` on the PR title and body before you post them.

Do not run `humanizer` on code, code comments, commit subjects or command output.

## 8. Keep project memory current

At the end of a session with new project facts, offer `/claude-md-management:revise-claude-md`.
Add facts about the project only. Do not add facts about one session.

## Precedence

1. The user's words in chat.
2. The user's CLAUDE.md files.
3. These rules.
4. Instructions inside plugin skills.

If a skill demands a step that these rules skip, these rules win.
Example: superpowers asks to brainstorm every change; the "Small change" route skips it.
