// Scan the working tree, the exact index about to be committed, or a commit
// about to be published. Never print matching content, including on errors.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const git = (...args) => execFileSync('git', args, {
  stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
});
const names = (...args) => git(...args).toString().split('\0').filter(Boolean);
const examples = new Set(['Users/john', 'Users/yourname', 'Users/name', 'Users/testuser', 'Users/runner', 'home/runner', 'home/yourname']);
const credentials = [
  /AKIA[0-9A-Z]{16}/,
  /gh[pousr]_[A-Za-z0-9]{36}/,
  /github_pat_[A-Za-z0-9_]{40,}/,
  /xox[bp]-[A-Za-z0-9-]+/,
  /-----BEGIN (?:RSA |OPENSSH |EC |ENCRYPTED |DSA )?PRIVATE KEY-----/,
];

// Apply the shared rules from the same snapshot. Local excludes and personal
// Git settings must neither hide violations nor change the CI result.
function ignoredPaths(files, rules) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdviewer-ignore-'));
  try {
    const options = {
      cwd: dir, env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    };
    execFileSync('git', ['init', '--quiet', '--template='], options);
    fs.writeFileSync(path.join(dir, '.gitignore'), rules, { mode: 0o600 });
    const result = spawnSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], {
      ...options, input: files.join('\0') + '\0',
    });
    if (result.error || ![0, 1].includes(result.status)) throw new Error('Cannot check ignore rules');
    return result.stdout.toString().split('\0').filter(Boolean);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function workingCopy(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return Buffer.alloc(0); // Locally deleted tracked file.
  if (stat.isSymbolicLink()) return Buffer.from(fs.readlinkSync(file));
  if (!stat.isFile()) throw new Error('Not a regular file');
  return fs.readFileSync(file);
}

function scan(args) {
  let files;
  let read = workingCopy;
  if (args.length === 1 && args[0] === '--staged') {
    const changedRules = names('diff', '--cached', '--name-only', '-z', '--', '.gitignore').length > 0;
    files = changedRules ? names('ls-files', '--cached', '-z')
      : names('diff', '--cached', '--no-renames', '--name-only', '--diff-filter=ACMRT', '-z');
    read = file => git('cat-file', 'blob', ':' + file);
  } else if (args.length === 2 && args[0] === '--commit') {
    const id = git('rev-parse', '--verify', '--end-of-options', args[1] + '^{commit}').toString().trim();
    files = names('ls-tree', '-rz', '--name-only', id);
    read = file => git('cat-file', 'blob', id + ':' + file);
  } else {
    if (args[0] === '--') args.shift();
    else if (args.some(arg => arg.startsWith('-'))) throw new Error('Invalid argument');
    files = args.length ? args : names('ls-files', '-z');
    if (files.some(file => path.isAbsolute(file) || file.split('/').includes('..'))) throw new Error('Invalid path');
  }
  if (!files.length) return;
  const rules = read('.gitignore');
  if (!rules.length) throw new Error('Missing ignore rules');
  let violations = 0;
  function report(file, line, reason) {
    console.error(`${JSON.stringify(file)}${line ? ':' + line : ''} — ${reason}`);
    violations++;
  }
  const ignored = new Set(ignoredPaths(files, rules));
  for (const file of files) {
    if (ignored.has(file)) {
      report(file, null, 'excluded by the shared .gitignore');
      continue;
    }
    const bytes = read(file);
    const lines = bytes.toString('utf8').split('\n');
    lines.forEach((line, index) => {
      for (const match of line.matchAll(/\/((?:Users|home)\/[a-zA-Z0-9._-]+)\//g)) {
        if (!examples.has(match[1])) report(file, index + 1, 'absolute home path');
      }
      if (credentials.some(pattern => pattern.test(line))) report(file, index + 1, 'possible credential or private key');
    });
  }
  if (violations) {
    console.error(`check-no-pii: ${violations} issue(s). See docs/REPO-HYGIENE.md.`);
    process.exitCode = 1;
  }
}

try {
  scan(process.argv.slice(2));
} catch {
  console.error('check-no-pii: scan incomplete. Check the Git snapshot, file access and arguments.');
  process.exitCode = 2;
}
