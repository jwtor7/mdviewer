# Public repository hygiene

mdviewer is public. Follow the [agent instructions](../AGENTS.md) when preparing a commit or a push. Review the file list and the actual contents. Automated checks cover specific patterns and can miss private information.

## What belongs in Git

Use repository-relative paths and synthetic fixtures. Build temporary files with `os.tmpdir()` and `mkdtemp`. Use placeholders in documentation. Review screenshots, archives, sample documents and logs for usernames, local paths and embedded metadata.

The shared [ignore rules](../.gitignore) exclude private environment files, local npm and cloud configuration, signing keys, personal workspace settings, developer scratchpads, agent state, review reports, dependencies and build outputs. Store local reviews in `.claude/`. Only sanitized `.env.example`, `.env.sample` and `.env.template` files are eligible as environment examples. Shared repository instructions such as `AGENTS.md` and `CLAUDE.md` stay visible.

Ignore rules take effect for untracked files. They do not remove earlier commits or untrack an existing path. Check `git ls-files -ci --exclude-standard` and use `git check-ignore -v --no-index -- <path>` to identify the matching rule. Confirm the scope with the owner before changing the index.

## What the checks cover

| Check | Scope |
| --- | --- |
| `bash scripts/check-no-pii.sh` | Current working contents of tracked files |
| `bash scripts/check-no-pii.sh -- <path> ...` | Named working files, including new ones |
| `bash scripts/check-no-pii.sh --staged` | Added or modified index blobs, including renames. A change to the shared rules triggers a full index check. |
| `bash scripts/check-no-pii.sh --commit <sha>` | All files in one commit, using its own ignore rules |
| `npm run lint` | ESLint security and secret detection in `src/` |

The [scanner](../scripts/check-no-pii.cjs) checks shared exclusions in an isolated Git directory and detects absolute home paths, common AWS, GitHub and Slack credentials, and private key headers. It reports the file, line and category without printing the matching text. The few allowed usernames represent test fixtures, CI runners or documentation examples. Exit code 1 indicates a finding. Code 2 means the check could not finish.

Husky runs the staged check before a commit. GitHub Actions checks the resulting checkout on pushes and pull requests. Before a public push, inspect **every outgoing commit**, including files deleted by later commits, commit messages and author metadata. Review the exact remote and ref. Publishing requires separate authorization.

If a check fails, correct the input or resolve the scanner failure. Keep private material out of the index and reports. If a credential has already been published, treat it as exposed and arrange revocation or rotation with the owner.
