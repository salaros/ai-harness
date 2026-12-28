---
name: pr-sweep
description: Take the open pull requests through to merged -- review each on three axes, fix what the review finds and what reviewers left unresolved, bring it up to date with its base, and merge it once its checks pass. Use whenever the user talks about reviewing, fixing, merging or sweeping pull requests, or right after opening a pull request.
argument-hint: "[review|fix|merge|land] [all|<number>...] [--repo owner/name] [--method merge|squash|rebase] [--keep-branch]"
---

# PR sweep

Takes each open pull request from "opened" to "merged": reviewed, fixed, up to date with its base branch and green. It merges on the user's behalf, so it merges only what the user agreed to sweep and stops at anything it cannot fix without guessing.

**Asking first.** A sweep merges on the user's behalf, so it starts only on their yes. When their own words already say what to sweep, those words are the yes, and asking again only slows them down: "merge the PR" (the one this session is working on), "merge #12", "review and merge everything open". Sweep exactly that. A request to review or fix without merging is that much of the sweep: stop before the merge and report. Arguments typed after the skill's command settle the scope the same way (see Arguments).

Ask only when the scope is unclear: the user mentions pull requests without saying which ones or whether to merge them, or you have just opened a pull request yourself and nobody has asked for a merge. Then list the open pull requests (step 1's command) and offer "all of them" first, then each one on its own, then "not now". A "not now" holds for the session. Ask through the harness's question tool; if there is none, ask in plain text and wait for the answer.

Works through the GitHub CLI, `gh`. A repository hosted elsewhere, or a `gh` that is missing or not signed in (`gh auth status`), gets a sentence saying so and no sweep. Check this before asking the user anything; a session with no shell to run `gh` in counts as missing.

## Arguments

Arguments come after the skill's command, in any order: `/salaros-ai-skills:pr-sweep fix 12 14`. Claude Code appends them to this text as an `ARGUMENTS:` line; other harnesses pass on whatever follows the command. With none, the user's own words decide, as in Asking first.

| Argument | Values | Default | Effect |
| --- | --- | --- | --- |
| mode | `review`, `fix`, `merge`, `land` | `merge` | How far each pull request goes (below). |
| pull requests | `all`, or numbers (`12` or `#12`) | the one the user named, else ask | Which open pull requests to sweep. |
| `--repo` | `owner/name` | the repository the user named, else the working directory's | The GitHub repository the pull requests belong to. |
| `--method` | `merge`, `squash`, `rebase` | the repository's (step 3.7) | The merge method, if the repository allows it. |
| `--keep-branch` | none | off | Skip Clean up (step 3.8). |

- `review`: steps 1 to 3.4 and the report. Nothing is committed, pushed or merged.
- `fix`: through step 3.6. Fixes are pushed and checks waited for, but nothing is merged.
- `merge`: the whole sweep.
- Several of `review`, `fix` and `merge` together mean the furthest of them: `review fix` is `fix`, and `review, fix and then merge` is `merge`. The joining words `and` and `then`, and commas, are skipped.
- `land`: for a pull request already reviewed. Skip steps 3.2 to 3.5, wait for the checks on its current head, merge at that head and clean up. Its current head is what gets merged, so use `merge` when anything on it has not been reviewed.

**The repository.** Settle it before anything else, since every number means a pull request in it: `--repo` when given, else one the user named in this conversation, else the one `gh repo view --json nameWithOwner` reports for the working directory. When none of these settles it (no `--repo`, nothing named, and the working directory is not a GitHub clone, or the session has been working across several repositories), ask which one, once, before validating. Pass `--repo <owner/name>` to every `gh` call, and write the owner and name out in `gh api` paths, whose `{owner}/{repo}` placeholders read the working directory. The steps that touch files (3.1, 3.2, 3.5, local clean-up in 3.8, and 4) need a clone of that repository: when the working directory is not one, `review` reads the diff with `gh pr diff <n> --repo <owner/name>`, `land` merges and deletes the branch on GitHub only, and `fix` and `merge` stop before step 3 and ask the user for the path of a clone.

**Validate before doing anything.** Read every argument first. Stop, and do nothing else, when one is not in the table, `land` comes with another mode (it skips the review the other asks for), `--repo` has no value or one that is not `owner/name`, a number is not an open pull request in the repository, `--method` has no value or an unknown one, `--method` names a method the repository does not allow, or `--method` or `--keep-branch` comes with `review` or `fix`, which merge nothing. Reply with the argument at fault, what was expected, the repository the arguments were checked against (so a wrong repository shows at once, and `--repo` can name the right one), and this usage line:

```text
pr-sweep [review|fix|merge|land] [all|<number>...] [--repo owner/name] [--method merge|squash|rebase] [--keep-branch]
```

Never guess what a typo meant: a sweep that merges is not the place for a best guess. Valid arguments are the user's yes for exactly what they name, so ask nothing further about scope.

## Permission to merge

Ask nothing about permissions up front. Whether a harness lets an agent run `gh pr merge` depends on more than the clone's settings files: a rule in the user's own or managed settings, the permission mode, or a harness that simply asks the user at the call. Reading `.claude/settings*.json` cannot tell, so run the merge when step 3.7 reaches it. A prompt the harness shows the user for that call is their decision: a no there is a no for that pull request, and the sweep moves on without offering a rule.

Only when the harness itself refuses the call (Claude Code's auto mode does unless a permission rule allows it), give the user the `gh pr merge` command to run by hand and, once per session, ask which of these to do, explaining each choice:

- **This clone only** (recommended): add the rule to `.claude/settings.local.json`. Agents may then merge pull requests in this checkout without a prompt, for this user only. The file is normally git-ignored, so nobody else's agent gains the right, and the user can delete the line at any time to take it back.
- **Everyone**: add the rule to `.claude/settings.json`. The file is committed, so once the change lands every collaborator's agent may merge without a prompt. Worth it only when the team has agreed that agents merge, and branch protection still applies to every merge.
- **No**: write nothing. Every step up to the merge still runs, and the sweep stops at each merge, gives the user the `gh pr merge` command to run by hand, and moves on.

The answer holds for the rest of the session; with a rule added, retry the refused merge. On a yes, add only `Bash(gh pr merge:*)` to the chosen file's `permissions.allow`, keeping what the list already holds. Claude Code asks the user before any write to those files, so expect that prompt. Allow nothing wider: `git push` and the read-only `gh` calls already run, and a blanket `Bash(gh:*)` would also let an agent close issues or edit repository settings. Another harness with its own permission file gets the equivalent single rule on the same choice; one without, and a user who answers "no", get the stop at each merge.

## Steps

The mode (see Arguments) says which of these steps run; without one, all of them do.

1. **List** the pull requests the user chose: `gh pr list --state open --json number,title,headRefName,baseRefName,isDraft,isCrossRepository,mergeable,author`. Leave out drafts, which their author has said are not ready, and pull requests from forks, which this clone cannot push to. Name each one you skip and why. Done when every chosen pull request is on the list or has been named as skipped.
2. **Order** them so that each merge leaves the others as they were: those with no shared files first, and a pull request based on another's branch after its base. Two pull requests making the same change (a bot's dependency bump beside a hand-written one, two fixes for one bug) are **duplicates**: compare what each changes, ask the user which supersedes the other, and close the superseded one only on their answer. Done when the order is written down and every duplicate has the user's answer.
3. **For each pull request**, in that order:
   1. **Check out** its branch: `git fetch`, then `git switch <head>`. When another worktree of this clone already holds the branch, run the sweep from that worktree instead. Done when `HEAD` is the pull request's head.
   2. **Update** it from its base: merge `origin/<base>` in and run the suite. A pushed branch is merged into, never rebased, so its history stays as reviewers saw it. Resolve each conflict from why each side made its change: read the commit messages and the pull requests or issues behind both sides, keep both intents where they are compatible, and where they are not, ask the user which behaviour is wanted rather than pick. Then run the repo's checks and finish the merge. Done when the branch merges cleanly and the suite passes.
   3. **Review** the diff against `origin/<base>` (`git diff origin/<base>...HEAD`) on the three axes below, and report each axis on its own, every finding marked blocking or optional (see Blocking or optional). Done when all three axes have reported.
   4. **Read** what reviewers left: `gh pr view <n> --comments` and the unresolved review threads (`gh api repos/{owner}/{repo}/pulls/<n>/comments`). Done when every unresolved comment is listed with the change it asks for.
   5. **Fix** every blocking finding and every comment you agree with. Leave the code alone for an optional finding: it goes in the report, for the user to pick from. A comment you disagree with goes in the report with your reason, for the user to answer; a reply posted in their name is theirs to send. Commit in the repo's own message convention (read it from `git log` and any `CONTRIBUTING` file), never with `--no-verify`. When the fixes change more than wording, review them too before you push: read only them (`git diff <head reviewed in step 3.3>..HEAD`) on the Correctness axis, in a fresh sub-agent where the harness can run one, and fix what blocks in that, with no third round. Push, then note the head commit (`git rev-parse HEAD`): it is the only commit the merge may take. Done when the suite passes, the fixes have had their own review where they need one, and each comment has either a fix or a reason in the report.
   6. **Wait** for the checks on that commit: `gh pr checks <n>`, run again a minute or two apart, for up to fifteen minutes; a `--watch` would block the session. A failure the fixes caused is fixed. A failure they did not cause, a check that needs a person's approval, or the fifteen minutes running out stops this pull request, and the sweep goes on to the next. Done when every check has passed, or the pull request is marked as stopped with the reason.
   7. **Merge** on GitHub: `gh pr merge <n> --<method> --match-head-commit <sha>`, with `<sha>` the head you noted in step 3.5 (in `land`, the current head). GitHub then merges under the repository's own rules, so local git settings play no part.
      - **Method.** `gh repo view --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed,viewerDefaultMergeMethod` says what the repository allows. Use its default when that is allowed, the only allowed method when there is one, and otherwise the history the base already has (merge commits in `git log --merges origin/<base>`, or none); ask the user when that does not settle it. GitHub has no fast-forward merge: `--rebase` is the nearest, a linear history with new commit IDs.
      - **Nothing unreviewed.** `--match-head-commit` refuses the merge if anyone pushed after that head. Then go back to Review (step 3.3) for the new commits rather than merge them unread.
      - Branch protection that blocks the merge is a stop, answered by the user, so `--admin` stays out.

      Done when `gh pr view <n>` reports it merged.
   8. **Clean up** the merged branch.
      - **On GitHub.** If the repository deletes head branches on merge (`gh repo view --json deleteBranchOnMerge`), GitHub has already removed it and retargeted the pull requests based on it. Otherwise retarget each open pull request whose base is this branch onto this one's base first (`gh pr edit <m> --base <base>`), because deleting a branch closes the pull requests based on it, then delete it: `git push origin --delete <head>`.
      - **Locally**, run `git fetch --prune` so the base includes the merge. If this worktree has the branch checked out, move off it with `git switch --detach origin/<base>`: a plain `git switch <base>` fails when another worktree, often the main checkout, holds the base. Then delete it with `git branch -d <head>`. Leave it when another worktree has it checked out: whoever works there still needs it. After a squash or rebase merge `-d` refuses, since the commits were rewritten; once `gh pr view <n>` confirms the merge, use `-D`.

      Done when the branch is gone on GitHub, and locally wherever no worktree holds it.
4. **Verify** the base branch once everything is merged: fetch it, check it out as `git switch --detach origin/<base>` (another worktree may hold the base branch itself), run the suite, and return to the branch you started on. A failure here is reported, not fixed quietly. Done when the suite has passed on the merged base, or its failure is in the report.
5. **Report**: per pull request, whether it was merged (and by which method), skipped or stopped, which branches were deleted, the findings and comments with what was done about each, the optional findings left open, and the result on the base branch. Done when the user can see every pull request's outcome and every comment's fate without asking.

## The three review axes

- **Spec**: does the change do what it set out to do? The spec is the issue the pull request or its commits reference (`#123`, `Closes #45`), or else the pull request's own description. Report what the spec asked for that is missing or partial, behaviour the spec did not ask for, and anything that looks implemented but wrong, quoting the spec line for each. With no spec at all, say so and skip this axis.
- **Correctness**: does the code work, whatever the spec says? Hunt for defects in the three passes below. Each finding carries a failure scenario: the input, state or platform that sets it off, and the wrong result that follows.
  - **Each hunk**, read with the whole function around it: for every changed line, ask what input, state, timing or platform makes it wrong. Look for a wrong or inverted condition, a bound off by one, an empty or missing value, a swallowed error, a copied line that kept the wrong variable.
  - **Each removed line**: name what it guaranteed (a guard, a validation, an error path, a test), then find where the new code guarantees it again. A guarantee with no new home is a finding.
  - **Each changed function**: search for its callers and check every one against the new behaviour: a new precondition, a different return value, a new failure, a changed order of effects.

  Check a claim the pull request makes about behaviour ("without this the script fails silently") the same way, by running or tracing it; a false claim is a finding. Report a defect that predates the change as pre-existing, and fix it only when the pull request set out to. This axis is never skipped. Done when every hunk, removed line and changed function has been through its pass.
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

**Blocking or optional.** A finding blocks the merge when it is one of these:

- a defect the change adds or exposes, with a failure scenario that the code's real callers, inputs or platforms can reach;
- a documented rule of the repo that the change breaks;
- something the spec asked for that is missing or wrong, or a claim in the description that is false.

Everything else is optional: a smell, a test that could be stronger, hardening against something nothing here does, a claim you could not check but have no evidence against. When in doubt whether a scenario can be reached, trace it; if you still cannot show it, the finding is optional and says what is unknown. A sound change gets a clean review: no blocking finding is a result, and needs nothing to fill the space.

Open each pull request's review with its verdict: "ready to merge" when nothing blocks, or "not ready" and what blocks it. "Ready to merge" stands beside optional findings, and asks for none of them first.

Report the axes apart and never rerank across them: code that follows every standard can still build the wrong thing, code that does exactly what was asked can still break the repo's conventions, and code that does both can still fail on an input nobody tried. Close each pull request's review with one line per axis: how many findings block, how many are optional, and the worst of them, never one winner across them. Where the harness can run sub-agents, run one per axis so neither colours the other.

## Stops

Stop and ask the user, rather than working around it, when:

- a hook rejects a commit or a push;
- a push would need `--force`;
- branch protection or a required review blocks the merge;
- the harness refuses `gh pr merge`: give the user the command to run, and offer the permission rule as described above, rather than merging some other way;
- a fix would change behaviour the pull request did not set out to change.

The spec and standards axes and the way conflicts are resolved are adapted from `code-review` and `resolving-merge-conflicts` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT); the smell list follows Martin Fowler's *Refactoring*, chapter 3. The text here is written for this collection.
