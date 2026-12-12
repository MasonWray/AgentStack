---
extends: shipping
when: Landing, shipping or merging pull requests, including when another playbook hands a PR to Shipping.
---

# Shipping: Mason merges

Mason's global rule (`~/.claude/rules/git.md`) is that agents never merge a pull request and never turn on auto-merge. Shipping still verifies each PR, then stops at merge-ready and hands the merge to Mason.

- **Replace** "Land bottom-up, one PR at a time." with: **Stop at merge-ready, bottom-up.** Never run `gh pr merge` or `origin pr merge`, never arm `--auto` or auto-merge, and never add a PR to a merge queue. For each PR in the verified run, from the lowest up, confirm that its head matches the verdict's head SHA, its checks pass and it is mergeable, and that its base is trunk or the PR below it. Then report it to Mason as ready for him to merge, with its verdict and pinned head SHA, in landing order. Cancel any pending auto-merge or queued merge you find, as step 1 says, and read the cancellation back.
- **Replace** "Leave the stack alone while it lands." with: **Leave the stack alone until Mason merges.** Start no watcher that waits for merges. When Mason says a PR has merged, read it back (`gh pr view <pr> --json state,mergedAt,baseRefName`). Then move the next PR onto trunk as the bundled step 4 describes: run `ship-pr inspect` and `ship-pr cancel-pending` first, retarget its base, replay only its own commits, and push with a lease. Re-check its verdict under step 3, and report it ready for Mason.
- **In** "Stop at the ceiling." the ceiling is the highest PR reported ready for Mason, not the highest PR merged.
