/**
 * Tests for the Markdown formatter (formatter.js).
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { truncateLines, estimateTokens, buildPrompt, getLanguageTag } from '../src/formatter.js';

describe('formatter.js - truncateLines', () => {
  test('returns original text when lines <= maxLines', () => {
    const text = 'line1\nline2\nline3';
    const result = truncateLines(text, 5);
    assert.equal(result, text);
  });

  test('returns original text when maxLines <= 0', () => {
    const text = 'line1\nline2\nline3';
    const result = truncateLines(text, 0);
    assert.equal(result, text);
  });

  test('truncates keeping first 40% and last 60%', () => {
    // 10 lines, maxLines = 6
    // first 40% = 2 lines, last 60% = 4 lines
    const lines = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
    const text = lines.join('\n');
    const result = truncateLines(text, 6);

    const resultLines = result.split('\n');
    assert.equal(resultLines.length, 6 + 3, 'Should have 6 content lines + marker + 2 blank lines');

    // Check first part (first 2 lines)
    assert.equal(resultLines[0], '1');
    assert.equal(resultLines[1], '2');

    // Check truncation marker exists
    const markerLine = resultLines.find(l => l.includes('truncated'));
    assert.ok(markerLine, 'Should have truncation marker');
    assert.ok(markerLine.includes('4'), 'Should mention 4 truncated lines');

    // Check last part (last 4 lines: 7,8,9,10)
    const lastContentStart = resultLines.indexOf('7');
    assert.ok(lastContentStart > 0, 'Should have last 4 lines');
    assert.equal(resultLines[lastContentStart], '7');
    assert.equal(resultLines[lastContentStart + 1], '8');
    assert.equal(resultLines[lastContentStart + 2], '9');
    assert.equal(resultLines[lastContentStart + 3], '10');
  });

  test('handles edge case with small maxLines', () => {
    const text = '1\n2\n3\n4\n5';
    const result = truncateLines(text, 3);
    // 40% of 3 = 1, 60% = 2, truncated = 2
    const resultLines = result.split('\n');
    assert.ok(result.includes('[... truncated 2 lines ...]'));
    assert.ok(resultLines.includes('1'));
    assert.ok(resultLines.includes('4'));
    assert.ok(resultLines.includes('5'));
  });

  test('handles single line over maxLines', () => {
    const text = 'only one line';
    const result = truncateLines(text, 1);
    assert.equal(result, text);
  });
});

describe('formatter.js - estimateTokens', () => {
  test('estimates tokens roughly 4 chars per token', () => {
    const text = 'a'.repeat(100); // 100 chars
    const tokens = estimateTokens(text);
    assert.equal(tokens, 25); // 100 / 4 = 25
  });

  test('handles empty string', () => {
    assert.equal(estimateTokens(''), 0);
  });

  test('handles unicode', () => {
    const text = '🎉'.repeat(10); // 10 emojis, ~40 chars in UTF-8
    const tokens = estimateTokens(text);
    assert.ok(tokens > 0);
  });
});

describe('formatter.js - getLanguageTag', () => {
  const testCases = [
    ['file.js', 'javascript'],
    ['file.jsx', 'javascript'],
    ['file.ts', 'typescript'],
    ['file.tsx', 'typescript'],
    ['file.json', 'json'],
    ['file.yaml', 'yaml'],
    ['file.yml', 'yaml'],
    ['file.toml', 'toml'],
    ['file.py', 'python'],
    ['file.rs', 'rust'],
    ['file.go', 'go'],
    ['file.java', 'java'],
    ['file.cpp', 'cpp'],
    ['file.c', 'c'],
    ['file.h', 'c'],
    ['file.cs', 'csharp'],
    ['file.php', 'php'],
    ['file.rb', 'ruby'],
    ['file.sh', 'bash'],
    ['file.bash', 'bash'],
    ['file.ps1', 'powershell'],
    ['file.sql', 'sql'],
    ['file.html', 'html'],
    ['file.css', 'css'],
    ['file.scss', 'scss'],
    ['file.md', 'markdown'],
    ['file.txt', 'text'],
    ['file.xml', 'xml'],
    ['Dockerfile', 'dockerfile'],
    ['file.tf', 'hcl'],
    ['file.lock', 'text'],
    ['file.unknown', 'text']
  ];

  for (const [filename, expected] of testCases) {
    test(`returns ${expected} for ${filename}`, () => {
      assert.equal(getLanguageTag(filename), expected);
    });
  }
});

describe('formatter.js - buildPrompt', () => {
  const baseGitContext = {
    currentBranch: 'feature/test',
    baseBranch: 'main',
    staged: false,
    status: { modified: ['src/index.js'], staged: [], untracked: ['new.txt'] },
    modifiedFiles: ['src/index.js'],
    diffStat: ' src/index.js | 5 +++++\n 1 file changed, 5 insertions(+)',
    unifiedDiff: 'diff --git a/src/index.js b/src/index.js\n+console.log("hello");',
    commitHistory: ['feat: add hello world'],
    fileContents: {
      'src/index.js': 'console.log("hello");\nconsole.log("world");'
    }
  };

  const baseEnvContext = {
    env: {
      platform: 'linux',
      arch: 'x64',
      nodeVersion: 'v20.0.0',
      shell: 'bash'
    },
    manifests: {
      packageJson: {
        name: 'test-project',
        version: '1.0.0',
        scripts: { test: 'node --test' },
        dependencies: {},
        devDependencies: {}
      }
    }
  };

  const baseOptions = {
    mode: 'review',
    maxLines: 600,
    fileContext: true,
    redact: true,
    stdout: false,
    out: null,
    include: []
  };

  test('builds complete prompt with all sections', () => {
    const prompt = buildPrompt(baseGitContext, baseEnvContext, baseOptions, { totalRedacted: 0 });

    assert.ok(prompt.includes('# PRPack Code Review Bundle'), 'Should have title');
    assert.ok(prompt.includes('## Metadata Summary'), 'Should have metadata section');
    assert.ok(prompt.includes('feature/test'), 'Should include current branch');
    assert.ok(prompt.includes('main'), 'Should include base branch');
    assert.ok(prompt.includes('## Commit History'), 'Should have commit history');
    assert.ok(prompt.includes('feat: add hello world'), 'Should include commit message');
    assert.ok(prompt.includes('## Unified Diff'), 'Should have diff section');
    assert.ok(prompt.includes('console.log("hello")'), 'Should include diff content');
    assert.ok(prompt.includes('## Modified File Contents'), 'Should have file contents');
    assert.ok(prompt.includes('src/index.js'), 'Should include file path');
    assert.ok(prompt.includes('## Project Manifests'), 'Should have manifests');
    assert.ok(prompt.includes('test-project'), 'Should include package name');
    assert.ok(prompt.includes('Instructions for AI Review'), 'Should have instructions');
    assert.ok(prompt.includes('Estimated token count'), 'Should have token estimate');
  });

  test('includes redaction warning when secrets found', () => {
    const prompt = buildPrompt(baseGitContext, baseEnvContext, baseOptions, {
      totalRedacted: 3,
      redactedTypes: ['AWS_ACCESS_KEY', 'GITHUB_TOKEN'],
      warning: '🔒 Redacted 3 potential secret(s): AWS_ACCESS_KEY, GITHUB_TOKEN'
    });

    assert.ok(prompt.includes('🔒 Redacted 3 potential secret(s)'), 'Should show redaction count');
    assert.ok(prompt.includes('AWS_ACCESS_KEY'), 'Should list redacted types');
    assert.ok(prompt.includes('GITHUB_TOKEN'), 'Should list redacted types');
  });

  test('shows warning when redaction disabled', () => {
    const prompt = buildPrompt(baseGitContext, baseEnvContext, baseOptions, {
      totalRedacted: 0,
      redactedTypes: [],
      warning: '⚠️  Secret redaction disabled (--no-redact). Output may contain sensitive data!'
    });

    assert.ok(prompt.includes('⚠️'), 'Should show warning emoji');
    assert.ok(prompt.includes('--no-redact'), 'Should mention flag');
  });

  test('excludes file contents when fileContext is false', () => {
    const options = { ...baseOptions, fileContext: false };
    const prompt = buildPrompt(baseGitContext, baseEnvContext, options, { totalRedacted: 0 });

    assert.ok(!prompt.includes('## Modified File Contents'), 'Should not have file contents section');
    assert.ok(prompt.includes('## Unified Diff'), 'Should still have diff section');
  });

  test('uses PR mode instructions', () => {
    const options = { ...baseOptions, mode: 'pr' };
    const prompt = buildPrompt(baseGitContext, baseEnvContext, options, { totalRedacted: 0 });

    assert.ok(prompt.includes('Generate GitHub PR Description'), 'Should have PR instructions');
    assert.ok(prompt.includes('PR Title'), 'Should have PR title section');
    assert.ok(prompt.includes('Checklist'), 'Should have checklist');
    assert.ok(prompt.includes('Test Plan'), 'Should have test plan');
  });

  test('uses security mode instructions', () => {
    const options = { ...baseOptions, mode: 'security' };
    const prompt = buildPrompt(baseGitContext, baseEnvContext, options, { totalRedacted: 0 });

    assert.ok(prompt.includes('Deep Security Audit'), 'Should have security audit instructions');
    assert.ok(prompt.includes('Authentication & Authorization'), 'Should have auth section');
    assert.ok(prompt.includes('Injection Risks'), 'Should have injection section');
    assert.ok(prompt.includes('Secret Exposure'), 'Should have secret exposure section');
    assert.ok(prompt.includes('Race Conditions'), 'Should have race conditions section');
    assert.ok(prompt.includes('CWE'), 'Should mention CWE');
  });

  test('handles empty commit history', () => {
    const gitContext = { ...baseGitContext, commitHistory: [] };
    const prompt = buildPrompt(gitContext, baseEnvContext, baseOptions, { totalRedacted: 0 });

    assert.ok(!prompt.includes('## Commit History'), 'Should not have empty commit history section');
  });

  test('handles empty diff', () => {
    const gitContext = { ...baseGitContext, unifiedDiff: '' };
    const prompt = buildPrompt(gitContext, baseEnvContext, baseOptions, { totalRedacted: 0 });

    assert.ok(!prompt.includes('## Unified Diff'), 'Should not have empty diff section');
  });

  test('handles missing manifests', () => {
    const envContext = { ...baseEnvContext, manifests: {} };
    const prompt = buildPrompt(baseGitContext, envContext, baseOptions, { totalRedacted: 0 });

    assert.ok(!prompt.includes('## Project Manifests'), 'Should not have empty manifests section');
  });

  test('includes staged indicator in metadata', () => {
    const gitContext = { ...baseGitContext, staged: true };
    const prompt = buildPrompt(gitContext, baseEnvContext, baseOptions, { totalRedacted: 0 });

    assert.ok(prompt.includes('Staged Only'), 'Should show staged status');
    assert.ok(prompt.includes('Yes'), 'Should show Yes for staged');
  });
});