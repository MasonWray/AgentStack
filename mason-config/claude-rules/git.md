# Git

## Branches

- Name a branch for the kind of change and what it does: `<type>/<short-kebab-name>`, such as `fix/dimension-rounding` or `feature/device-placement`. Types: `feature`, `fix`, `docs`, `refactor`, `chore`.
- Never start a branch with `claude/`. When a session starts on a `claude/...` branch the app made, rename it with `git branch -m <type>/<name>` before the first push or pull request.

## Commits and pushes

- Never commit to, merge into, or push to `main`, in any repo. Changes reach `main` only through a pull request.
- Commit whenever it is reasonable: a finished, checked piece of work. This needs no permission. Push the branch you committed to.
- Before committing, check which branch is checked out:
  - **On `main`:** create a branch (named as above) and commit there.
  - **On a branch the change belongs to:** commit there. Don't create another branch.
  - **On a branch the change doesn't belong to:** ask which branch it should go on.
- Follow-up work on an open pull request goes on that PR's branch, in its existing worktree. Leave no stray branches or worktrees behind.
- Before pushing to a pull request's branch, check that the PR is still open (`gh pr view`). Pushing to the branch of a PR that was merged and deleted recreates it, and the commit never reaches `main`. If it has merged, put the change on a new branch, or on another open branch it belongs to.

## Pull requests

- Ask before opening a pull request.
- Title: `type(scope): subject`, using the same types as branch names.
- Never merge a pull request and never turn on auto-merge. Mason merges.
- All pull requests are squash-merged.
