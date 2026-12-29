const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function isolatedRepo(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'mdviewer-hygiene-test-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  // Do not inherit the parent hook's Git directory, index, config or excludes.
  const options = { cwd, env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' };
  const git = (...args) => execFileSync('git', args, options);
  git('init', '--quiet', '--template=');
  git('config', 'core.ignorecase', 'false');
  fs.mkdirSync(path.join(cwd, 'scripts'));
  for (const name of ['.gitignore', 'scripts/check-no-pii.sh', 'scripts/check-no-pii.cjs']) {
    fs.copyFileSync(path.join(__dirname, '../..', name), path.join(cwd, name));
  }
  git('add', '--', '.gitignore');
  const scan = (...args) => spawnSync('bash', ['scripts/check-no-pii.sh', ...args], options);
  return { git, scan, cwd, options };
}

test('shared exclusions work without local Git excludes and leave public code and sanitized samples visible', t => {
  const { options } = isolatedRepo(t);
  const excluded = [
    'docs/SECURITY.md', 'openwiki/security.md', 'private.env.local', '.vscode/settings.json', '.idea/workspace.xml', '.env', '.env.production.local', '.envrc',
    'demo/.env.local', '.aws/credentials', '.npmrc', 'keys/service.pem', 'keys/file.key',
    'app.p8', 'signing.p12', 'test.pfx', 'thing.mobileprovision', '.secrets/key', 'secrets.local.json',
    '.claude/codex-review.md', '.codex/session', '.agents/work', 'CLAUDE.local.md', 'ISA.md',
    '.cursor/state', '.code-review-graph/graph.db', 'example.local.code-workspace', '.mdviewer-test.tmp',
  ];
  const visible = [
    'AGENTS.md', 'CLAUDE.md', 'docs/SECURITY-MODEL.md', '.env.example', '.env.sample', '.env.template',
    'src/main/storage/documentStore.ts', 'src/saveWorkflow.test.tsx', 'tests/packaging/repo-hygiene.test.cjs',
  ];
  const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
    ...options, input: [...excluded, ...visible].join('\0') + '\0',
  });
  assert.equal(result.status, 0);
  assert.deepEqual(result.stdout.split('\0').filter(Boolean), excluded);
});

test('scans staged bytes, handles unusual filenames, and redacts private values', t => {
  const { cwd, git, scan } = isolatedRepo(t);
  const file = 'example:name with spaces\nand newline.txt';
  const secret = '-----' + 'BEGIN ' + 'PRIVATE KEY-----';
  const privatePath = '/' + 'Users/' + 'private-fixture/secret';
  const examplePath = '/' + 'Users/' + 'john/sample';
  fs.writeFileSync(path.join(cwd, file), secret + '\n' + examplePath + ' ' + privatePath);
  git('add', '--', file);
  fs.writeFileSync(path.join(cwd, file), 'clean working copy');
  assert.equal(scan().status, 0);
  const staged = scan('--staged');
  assert.equal(staged.status, 1);
  assert.match(staged.stderr, /private key/);
  assert.match(staged.stderr, /absolute home path/);
  assert.ok(!staged.stderr.includes(secret) && !staged.stderr.includes(privatePath));
  git('add', '--', file);
  fs.writeFileSync(path.join(cwd, file), secret);
  assert.equal(scan('--staged').status, 0);
  assert.equal(scan().status, 1);
  assert.equal(scan('--commit', 'missing').status, 2);
});

test('rejects a force-added private path even when the working ignore rules differ', t => {
  const { git, scan, cwd } = isolatedRepo(t);
  fs.writeFileSync(path.join(cwd, '.env.local'), 'synthetic test value');
  git('add', '-f', '--', '.env.local');
  fs.writeFileSync(path.join(cwd, '.gitignore'), '# no rules');
  const result = scan('--staged');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /excluded by the shared/);
});
