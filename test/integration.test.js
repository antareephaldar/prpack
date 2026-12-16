/**
 * Integration tests for the full prpack CLI.
 * Creates temporary git repositories and tests end-to-end behavior.
 */

import { test, describe, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const PRPACK_BIN = join(process.cwd(), 'bin', 'prpack.js');

// Helper to create a temporary directory
function createTempDir() {
  return mkdtempSync(join(tmpdir(), 'prpack-test-'));
}

// Helper to run prpack in a directory
function runPrpack(args, cwd, env = {}) {
  const result = spawnSync('node', [PRPACK_BIN, ...args], {
    cwd,
    encoding: 'utf-8',
    env: { ...process.env, ...env },
    maxBuffer: 1024 * 1024 * 10,
    windowsHide: true
  });
  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    status: result.status,
    signal: result.signal
  };
}

// Helper to run git commands
function runGit(args, cwd) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf-8',
    windowsHide: true
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

describe('integration tests', () => {
  let testDir;
  let originalCwd;

  before(() => {
    originalCwd = process.cwd();
  });

  after(() => {
    process.chdir(originalCwd);
  });

  beforeEach(() => {
    testDir = createTempDir();
    process.chdir(testDir);

    // Initialize git repo
    runGit(['init'], testDir);
    runGit(['config', 'user.email', 'test@prpack.test'], testDir);
    runGit(['config', 'user.name', 'Prpack Test'], testDir);
    runGit(['checkout', '-b', 'main'], testDir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    try {
      rmSync(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  test('basic workflow: init, commit, modify, run prpack', () => {
    // Create initial file
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);

    // Create feature branch
    runGit(['checkout', '-b', 'feature'], testDir);

    // Modify file
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\nconsole.log("feature");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: add feature'], testDir);

    // Run prpack
    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('# PRPack Code Review Bundle'), 'Should have title');
    assert.ok(result.stdout.includes('feature'), 'Should mention feature branch');
    assert.ok(result.stdout.includes('main'), 'Should mention main branch');
    assert.ok(result.stdout.includes('feat: add feature'), 'Should include commit');
    assert.ok(result.stdout.includes('console.log("v2")'), 'Should include diff');
    assert.ok(result.stdout.includes('console.log("feature")'), 'Should include diff');
    assert.ok(result.stdout.includes('index.js'), 'Should include file path');
  });

  test('--staged flag only reviews staged changes', () => {
    // Create initial file
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);

    // Create feature branch
    runGit(['checkout', '-b', 'feature'], testDir);

    // Modify file (unstaged)
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\nconsole.log("unstaged");\n', 'utf-8');

    // Stage a different change
    writeFileSync(join(testDir, 'staged.js'), 'console.log("staged");\n', 'utf-8');
    runGit(['add', 'staged.js'], testDir);

    // Run prpack with --staged
    const result = runPrpack(['--staged', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('staged.js'), 'Should include staged file');
    assert.ok(!result.stdout.includes('unstaged'), 'Should not include unstaged changes');
  });

  test('--mode pr generates PR description', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: update'], testDir);

    const result = runPrpack(['--mode', 'pr', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('Generate GitHub PR Description'), 'Should have PR instructions');
    assert.ok(result.stdout.includes('PR Title'), 'Should have PR title section');
    assert.ok(result.stdout.includes('Checklist'), 'Should have checklist');
  });

  test('--mode security generates security audit prompt', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: update'], testDir);

    const result = runPrpack(['--mode', 'security', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('Deep Security Audit'), 'Should have security instructions');
    assert.ok(result.stdout.includes('Authentication'), 'Should have auth section');
    assert.ok(result.stdout.includes('Injection'), 'Should have injection section');
  });

  test('--out flag writes to file', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: update'], testDir);

    const outputFile = join(testDir, 'prpack-output.md');
    const result = runPrpack(['--out', outputFile], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(existsSync(outputFile), 'Output file should exist');
    const content = readFileSync(outputFile, 'utf-8');
    assert.ok(content.includes('# PRPack Code Review Bundle'), 'File should have title');
  });

  test('--max-lines truncates output', () => {
    // Create a file with many lines
    const lines = Array.from({ length: 100 }, (_, i) => `console.log("line ${i}");`);
    writeFileSync(join(testDir, 'big.js'), lines.join('\n'), 'utf-8');
    runGit(['add', 'big.js'], testDir);
    runGit(['commit', '-m', 'feat: big file'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    // Modify many lines
    const newLines = Array.from({ length: 100 }, (_, i) => `console.log("modified ${i}");`);
    writeFileSync(join(testDir, 'big.js'), newLines.join('\n'), 'utf-8');
    runGit(['add', 'big.js'], testDir);
    runGit(['commit', '-m', 'feat: modify big'], testDir);

    const result = runPrpack(['--max-lines', '20', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('[... truncated'), 'Should have truncation marker');
  });

  test('--no-file-context excludes file contents', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: update'], testDir);

    const result = runPrpack(['--no-file-context', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(!result.stdout.includes('## Modified File Contents'), 'Should not have file contents section');
    assert.ok(result.stdout.includes('## Unified Diff'), 'Should still have diff');
  });

  test('--no-redact disables redaction with warning', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    // Add a file with a fake secret
    writeFileSync(join(testDir, 'secret.js'), 'const KEY = "sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef";\n', 'utf-8');
    runGit(['add', 'secret.js'], testDir);
    runGit(['commit', '-m', 'feat: add secret'], testDir);

    const result = runPrpack(['--no-redact', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stderr.includes('--no-redact'), 'Should warn about disabled redaction');
    assert.ok(result.stdout.includes('sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef'), 'Secret should NOT be redacted');
  });

  test('redacts secrets from .env files', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    // Create .env with secret
    writeFileSync(join(testDir, '.env'), 'API_KEY=sk-test1234567890abcdef\n', 'utf-8');

    // Add a file that uses the secret
    writeFileSync(join(testDir, 'config.js'), 'const key = "sk-test1234567890abcdef";\n', 'utf-8');
    runGit(['add', 'config.js'], testDir);
    runGit(['commit', '-m', 'feat: add config'], testDir);

    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stderr.includes('Redacted'), 'Should report redactions');
    assert.ok(!result.stdout.includes('sk-test1234567890abcdef'), 'Secret should be redacted in output');
    assert.ok(result.stdout.includes('[REDACTED:'), 'Should have redaction marker');
  });

  test('redacts various secret patterns', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    // Add file with multiple secret types
    const fakeSlackToken = 'xoxb-' + '123456789012-abcdefghijklmnop';
    const secrets = [
      'const awsKey = "AKIAIOSFODNN7EXAMPLE";',
      'const ghToken = "ghp_abcdefghijklmnopqrstuvwxyz123456";',
      'const openaiKey = "sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef";',
      'const stripeKey = "sk_live_abcdefghijklmnopqrstuv";',
      `const slackToken = "${fakeSlackToken}";`,
      'const googleKey = "AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567";',
      'const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";',
      'const dbUrl = "postgres://user:secretpass@localhost:5432/db";'
    ];
    writeFileSync(join(testDir, 'secrets.js'), secrets.join('\n'), 'utf-8');
    runGit(['add', 'secrets.js'], testDir);
    runGit(['commit', '-m', 'feat: add secrets'], testDir);

    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stderr.includes('Redacted'), 'Should report redactions');

    // Check all secret types are redacted
    assert.ok(!result.stdout.includes('AKIAIOSFODNN7EXAMPLE'), 'AWS key should be redacted');
    assert.ok(!result.stdout.includes('ghp_abcdefghijklmnopqrstuvwxyz123456'), 'GitHub token should be redacted');
    assert.ok(!result.stdout.includes('sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef'), 'OpenAI key should be redacted');
    assert.ok(!result.stdout.includes('sk_live_abcdefghijklmnopqrstuv'), 'Stripe key should be redacted');
    assert.ok(!result.stdout.includes(fakeSlackToken), 'Slack token should be redacted');
    assert.ok(!result.stdout.includes('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567'), 'Google key should be redacted');
    assert.ok(!result.stdout.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), 'JWT should be redacted');
    assert.ok(!result.stdout.includes('secretpass'), 'DB password should be redacted');
  });

  test('--include adds extra files', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    // Create extra files not in git
    writeFileSync(join(testDir, 'README.md'), '# My Project\n\nDescription here.\n', 'utf-8');
    writeFileSync(join(testDir, 'config.json'), '{"setting": "value"}\n', 'utf-8');

    const result = runPrpack(['--include', 'README.md,config.json', '--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('README.md'), 'Should include README.md');
    assert.ok(result.stdout.includes('config.json'), 'Should include config.json');
    assert.ok(result.stdout.includes('# My Project'), 'Should include README content');
    assert.ok(result.stdout.includes('setting'), 'Should include config content');
  });

  test('handles repo with no commits (working tree diff)', () => {
    // Fresh repo, no commits yet
    writeFileSync(join(testDir, 'index.js'), 'console.log("hello");\n', 'utf-8');

    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('# PRPack Code Review Bundle'), 'Should have title');
    assert.ok(result.stdout.includes('index.js'), 'Should include file');
    assert.ok(result.stdout.includes('console.log("hello")'), 'Should include content');
  });

  test('handles detached HEAD gracefully', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);

    // Get commit hash
    const commitHash = runGit(['rev-parse', 'HEAD'], testDir);
    runGit(['checkout', commitHash], testDir); // Detached HEAD

    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('# PRPack Code Review Bundle'), 'Should have title');
  });

  test('excludes lockfiles from diff', () => {
    writeFileSync(join(testDir, 'package.json'), '{"name": "test"}\n', 'utf-8');
    writeFileSync(join(testDir, 'package-lock.json'), '{"lockfileVersion": 1}\n', 'utf-8');
    runGit(['add', 'package.json', 'package-lock.json'], testDir);
    runGit(['commit', '-m', 'feat: add package'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    writeFileSync(join(testDir, 'package.json'), '{"name": "test", "version": "2.0.0"}\n', 'utf-8');
    writeFileSync(join(testDir, 'package-lock.json'), '{"lockfileVersion": 2}\n', 'utf-8');
    runGit(['add', 'package.json', 'package-lock.json'], testDir);
    runGit(['commit', '-m', 'feat: update package'], testDir);

    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(!result.stdout.includes('package-lock.json'), 'Lockfile should be excluded from diff');
  });

  test('handles binary files gracefully', () => {
    writeFileSync(join(testDir, 'index.js'), 'console.log("v1");\n', 'utf-8');
    runGit(['add', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: initial commit'], testDir);
    runGit(['checkout', '-b', 'feature'], testDir);

    // Create a binary file (small PNG header) and modify a text file
    const pngHeader = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    writeFileSync(join(testDir, 'image.png'), pngHeader, 'binary');
    writeFileSync(join(testDir, 'index.js'), 'console.log("v2");\n', 'utf-8');
    runGit(['add', 'image.png', 'index.js'], testDir);
    runGit(['commit', '-m', 'feat: add image'], testDir);

    const result = runPrpack(['--stdout'], testDir);

    assert.equal(result.status, 0, `prpack failed: ${result.stderr}`);
    assert.ok(result.stdout.includes('index.js'), 'Should still process text files');
    assert.ok(result.stdout.includes('console.log("v2")'), 'Should include text file changes');
    assert.ok(!result.stdout.includes('image.png'), 'Binary file contents should be excluded');
  });

  test('help flag shows help and exits 0', () => {
    const result = runPrpack(['--help'], testDir);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes('Usage:'));
    assert.ok(result.stdout.includes('--base'));
    assert.ok(result.stdout.includes('--mode'));
  });

  test('version flag shows version and exits 0', () => {
    const result = runPrpack(['--version'], testDir);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.match(/prpack v\d+\.\d+\.\d+/));
  });

  test('invalid flag shows error and exits 1', () => {
    const result = runPrpack(['--invalid-flag'], testDir);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('unknown-flag') || result.stderr.includes('invalid-flag'));
  });

  test('missing base value shows error', () => {
    const result = runPrpack(['--base'], testDir);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('base') && result.stderr.includes('value'));
  });

  test('missing max-lines value shows error', () => {
    const result = runPrpack(['--max-lines'], testDir);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('max-lines') && result.stderr.includes('value'));
  });

  test('invalid mode shows error', () => {
    const result = runPrpack(['--mode', 'invalid'], testDir);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('mode') && result.stderr.includes('review'));
  });
});