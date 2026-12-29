# mdviewer agent instructions

This repository is public. Treat every file, commit message, branch name and release artifact as public once pushed. Follow [the engineering guide](docs/AGENTS.md) and [repository hygiene](docs/REPO-HYGIENE.md).

## Before staging or committing

1. Check the branch, `git status --short --branch --untracked-files=all`, both diffs and the contents of each proposed new file. Distinguish existing work from your edits. Do not move, discard or include unrelated work.
2. Tell the user exactly what you propose to stage or commit. Give the branch, commit subject, and every repo-relative path with its status (add, modify, rename or delete), purpose and any public exposure risk. Identify exclusions by category without printing secrets, personal paths or private file contents.
3. Get explicit authorization for the proposed scope. An edit request alone does not authorize staging, commits, merges, publication or a push. Use explicit paths or reviewed hunks. Avoid bulk adds, automatic staging, force-adding ignored files and bypassing hooks.
4. Inspect `git diff --cached --name-status` and the full `git diff --cached`. Run `git diff --cached --check`, `bash scripts/check-no-pii.sh --staged`, lint, type checks and the relevant tests. Review binaries and generated files separately. Stop on an unexpected path, sensitive content, failed check or scope change.
5. After committing, inspect the actual commit. Report its SHA, subject, exact paths, checks, remaining local changes and whether anything was pushed.

## Before a public push

1. Confirm the remote host, repository and destination branch without displaying credentials. Verify the current remote tip. Identify the exact source SHA and every outgoing commit, including preexisting commits and any content later deleted. For a new branch, identify the verified remote base and all newly published history.
2. Review each commit's message, author metadata, diff and paths. Run `bash scripts/check-no-pii.sh --commit <sha>` for **each** outgoing snapshot. A clean final diff cannot establish that earlier commits are safe.
3. Give the user the public destination, source and destination refs, old and proposed tips, every outgoing SHA and subject, and the added, changed, renamed and deleted paths per commit. Explain what stays local. Get explicit authorization for that push. Permission to commit locally is separate.
4. Push only the approved source and destination. If the target or outgoing set changes, stop and refresh the review. Never include other branches, tags, history rewrites, deletions, release uploads or publication implicitly.
5. Verify the remote ref after the push. Report the observed SHA, branch, exact published range and any uncertainty. Distinguish attempted, committed locally, pushed and verified.

Keep personal editor and agent settings, local review reports, credentials, signing material, private data and machine-specific paths out of Git. Use synthetic test fixtures. Never paste a credential into a report or a commit message.
