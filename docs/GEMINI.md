# Project Context: Security Remediation

# Public repository workflow

Follow the [shared agent instructions](../AGENTS.md) for staging, local commits, merges and remote publication. The public change manifest and separate push authorization apply to every branch.

### Commit Message Requirements

**Format:** Short, imperative, specific

**Examples:**
- Add JWT authentication middleware
- Fix timeout handling in job runner
- Update setup instructions in README

**NEVER add:**
- "Generated with Claude Code" footers
- "Co-Authored-By: Claude" tags

The user is the author.

---

## Branch strategy

Use the working branch the user selected. For new work, use short-lived branches with descriptive names such as `feature/`, `fix/` or `docs/`. Follow [AGENTS.md](../AGENTS.md) for any operation that changes local history or remote refs.

## Release Protocol

### 1. Mandatory Pre-Merge Checks
- [ ] **Bump Version**: Update `version` in `package.json` (e.g., 2.7.0 -> 2.7.1 for fixes)
- [ ] **Update Documentation**:
    - **CHANGELOG.md**: Add detailed entry under new version header.
    - **README.md**: Update "Latest Version" references if applicable (keep it minimal, ~309 lines).
- [ ] **Verify Build**: Ensure `npm start` runs without errors.

### 2. Commit Standards
- **Subject**: Use imperative mood ("Bump version to 2.7.1", "Update changelog").
- **Content**: Include version bump and documentation updates in the same commit or immediately following the feature merge.

### 3. "Remembering" Strategy
- **ALWAYS** check this Release Protocol before asking to push.
- **NEVER** skip version bumps for meaningful changes (fix, feat).
