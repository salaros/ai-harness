---
name: pr-sweep
description: Take the open pull requests through to merged -- review each on two axes, fix what the review finds and what reviewers left unresolved, bring it up to date with its base, and merge it once its checks pass. Use when the user asks to review, fix and merge the open PRs, or right after opening a pull request.
---

# PR sweep

Takes each open pull request from "opened" to "merged": reviewed, fixed, up to date with its base branch and green. It merges on the user's behalf, so it merges only what the user agreed to sweep and stops at anything it cannot fix without guessing.

**Asking first.** List the open pull requests (step 1's command) and ask the user whether to sweep them: "all of them" first, then each one on its own, then "not now". Ask when the user brings up open pull requests, and once right after you open a pull request yourself. A "not now" holds for the session. A sweep starts on a yes and on nothing else.

Ask through the harness's question tool. If there is none, ask in plain text and wait for the answer.

Works through the GitHub CLI, `gh`. A repository hosted elsewhere, or a `gh` that is missing or not signed in (`gh auth status`), gets a sentence saying so and no sweep.

## Permission to merge

A harness may refuse `gh pr merge` from an agent: Claude Code's auto mode does unless a permission rule allows it. Before the sweep starts, look for `Bash(gh pr merge:*)` under `permissions.allow` in `.claude/settings.json` and `.claude/settings.local.json`. When neither holds it and the harness is Claude Code, ask the user which to do, explaining each choice:

- **This clone only** (recommended): add the rule to `.claude/settings.local.json`. Agents may then merge pull requests in this checkout without a prompt, for this user only. The file is normally git-ignored, so nobody else's agent gains the right, and the user can delete the line at any time to take it back.
- **Everyone**: add the rule to `.claude/settings.json`. The file is committed, so once the change lands every collaborator's agent may merge without a prompt. Worth it only when the team has agreed that agents merge, and branch protection still applies to every merge.
- **No**: write nothing. Every step up to the merge still runs, and the sweep stops at each merge, gives the user the `gh pr merge` command to run by hand, and moves on.

On a yes, add only `Bash(gh pr merge:*)` to the chosen file's `permissions.allow`, keeping what the list already holds. Claude Code asks the user before any write to those files, so expect that prompt. Allow nothing wider: `git push` and the read-only `gh` calls already run, and a blanket `Bash(gh:*)` would also let an agent close issues or edit repository settings. Another harness with its own permission file gets the equivalent single rule on the same choice; one without, and a user who answers "no", get the stop at each merge.

## Steps

1. **List** the pull requests the user chose: `gh pr list --state open --json number,title,headRefName,baseRefName,isDraft,isCrossRepository,mergeable,author`. Leave out drafts, which their author has said are not ready, and pull requests from forks, which this clone cannot push to. Name each one you skip and why. Done when every chosen pull request is on the list or has been named as skipped.
2. **Order** them so that each merge leaves the others as they were: those with no shared files first, and a pull request based on another's branch after its base. Two pull requests making the same change (a bot's dependency bump beside a hand-written one, two fixes for one bug) are **duplicates**: compare what each changes, ask the user which supersedes the other, and close the superseded one only on their answer. Done when the order is written down and every duplicate has the user's answer.
3. **For each pull request**, in that order:
   1. **Check out** its branch: `git fetch`, then `git switch <head>`. When another worktree of this clone already holds the branch, run the sweep from that worktree instead. Done when `HEAD` is the pull request's head.
   2. **Update** it from its base: merge `origin/<base>` in and run the suite. A pushed branch is merged into, never rebased, so its history stays as reviewers saw it. Resolve each conflict from why each side made its change: read the commit messages and the pull requests or issues behind both sides, keep both intents where they are compatible, and where they are not, ask the user which behaviour is wanted rather than pick. Then run the repo's checks and finish the merge. Done when the branch merges cleanly and the suite passes.
   3. **Review** the diff against `origin/<base>` (`git diff origin/<base>...HEAD`) on the two axes below, and report each axis on its own. Review critically: look for a finding before you conclude there is none. Done when both axes have reported.
   4. **Read** what reviewers left: `gh pr view <n> --comments` and the unresolved review threads (`gh api repos/{owner}/{repo}/pulls/<n>/comments`). Done when every unresolved comment is listed with the change it asks for.
   5. **Fix** every finding and every comment you agree with. A comment you disagree with goes in the report with your reason, for the user to answer; a reply posted in their name is theirs to send. Commit in the repo's own message convention (read it from `git log` and any `CONTRIBUTING` file), never with `--no-verify`, and push. Done when the suite passes and each comment has either a fix or a reason in the report.
   6. **Wait** for the pull request's checks: `gh pr checks <n>`, run again a minute or two apart, for up to fifteen minutes; a `--watch` would block the session. A failure the fixes caused is fixed. A failure they did not cause, a check that needs a person's approval, or the fifteen minutes running out stops this pull request, and the sweep goes on to the next. Done when every check has passed, or the pull request is marked as stopped with the reason.
   7. **Merge** with `gh pr merge <n> --merge`, keeping the branch's commits as they are. Branch protection that blocks the merge is a stop, answered by the user, so `--admin` stays out. Done when `gh pr view <n>` reports it merged.
4. **Verify** the base branch once everything is merged: fetch it, check it out, run the suite, and return to the branch you started on. A failure here is reported, not fixed quietly. Done when the suite has passed on the merged base, or its failure is in the report.
5. **Report**: per pull request, whether it was merged, skipped or stopped, the findings and comments with what was done about each, and the result on the base branch. Done when the user can see every pull request's outcome and every comment's fate without asking.

## The two review axes

- **Spec**: does the change do what it set out to do? The spec is the issue the pull request or its commits reference (`#123`, `Closes #45`), or else the pull request's own description. Report what the spec asked for that is missing or partial, behaviour the spec did not ask for, and anything that looks implemented but wrong, quoting the spec line for each. With no spec at all, say so and skip this axis.
- **Standards**: does the change follow how this repo says code should be written? Search the repo for every file that documents how code should be written; `CONTRIBUTING.md` and `CODING_STANDARDS.md` must be on the list when they exist. Cite the rule for each finding, and skip anything tooling already enforces. On top of what the repo documents, check the diff for the smells below, from Martin Fowler's *Refactoring* (chapter 3), so the axis has something to hold the code to even when the repo documents nothing. Each is a judgement call, reported as "possible Feature Envy", never as a hard violation, and a documented repo standard that endorses something on the list wins:
  - **Mysterious Name**: a name that does not reveal what the thing does or holds. → Rename it; if no honest name comes, the design is murky.
  - **Duplicated Code**: the same logic shape in more than one hunk or file. → Extract the shared shape and call it from both.
  - **Feature Envy**: a method that reaches into another object's data more than its own. → Move it onto the data it envies.
  - **Data Clumps**: the same few fields or parameters travelling together. → Bundle them into one type.
  - **Primitive Obsession**: a primitive or string standing in for a domain concept. → Give the concept its own small type.
  - **Repeated Switches**: the same `switch` or `if` cascade on the same type in several places. → Polymorphism, or one map both sites share.
  - **Shotgun Surgery**: one logical change forcing scattered edits across many files. → Gather what changes together into one module.
  - **Divergent Change**: one module edited for several unrelated reasons. → Split it so each part changes for one reason.
  - **Speculative Generality**: abstractions, parameters or hooks for needs the spec does not have. → Delete them until a real need shows.
  - **Message Chains**: long `a.b().c().d()` navigation the caller should not depend on. → Hide the walk behind one method.
  - **Middle Man**: a class or function that mostly delegates onward. → Cut it and call the real target.
  - **Refused Bequest**: a subclass that ignores or overrides most of what it inherits. → Drop the inheritance for composition.

Report the axes apart and never rerank across them: code that follows every standard can still build the wrong thing, and code that does exactly what was asked can still break the repo's conventions. Close each pull request's review with one line per axis: how many findings it has and the worst of them, never one winner across both. Where the harness can run sub-agents, run one per axis so neither colours the other.

## Stops

Stop and ask the user, rather than working around it, when:

- a hook rejects a commit or a push;
- a push would need `--force`;
- branch protection or a required review blocks the merge;
- the harness refuses `gh pr merge`: give the user the command to run, and offer the permission rule as described above, rather than merging some other way;
- a fix would change behaviour the pull request did not set out to change.

The two-axis review and the way conflicts are resolved are adapted from `code-review` and `resolving-merge-conflicts` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT); the smell list follows Martin Fowler's *Refactoring*, chapter 3. The text here is written for this collection.
