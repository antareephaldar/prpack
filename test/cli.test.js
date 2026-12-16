/**
 * Tests for the CLI argument parser (cli.js).
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, generateHelp, generateVersion } from '../src/cli.js';

describe('cli.js - parseArgs', () => {
  test('parses --base flag with value', () => {
    const options = parseArgs(['--base', 'main']);
    assert.equal(options.base, 'main');
  });

  test('parses -b flag with value', () => {
    const options = parseArgs(['-b', 'develop']);
    assert.equal(options.base, 'develop');
  });

  test('parses --base=value format', () => {
    const options = parseArgs(['--base=main']);
    assert.equal(options.base, 'main');
  });

  test('parses --staged flag', () => {
    const options = parseArgs(['--staged']);
    assert.equal(options.staged, true);
  });

  test('parses -S flag', () => {
    const options = parseArgs(['-S']);
    assert.equal(options.staged, true);
  });

  test('parses --mode flag with valid values', () => {
    const modes = ['review', 'pr', 'security'];
    for (const mode of modes) {
      const options = parseArgs(['--mode', mode]);
      assert.equal(options.mode, mode, `Mode ${mode} should be parsed`);
    }
  });

  test('parses -m flag with valid values', () => {
    const options = parseArgs(['-m', 'pr']);
    assert.equal(options.mode, 'pr');
  });

  test('rejects invalid mode values', () => {
    const options = parseArgs(['--mode', 'invalid']);
    assert.ok(options._unknown.length > 0, 'Should report error for invalid mode');
    assert.ok(options._unknown[0].includes('mode'), 'Error should mention mode');
  });

  test('parses --stdout flag', () => {
    const options = parseArgs(['--stdout']);
    assert.equal(options.stdout, true);
  });

  test('parses -s flag', () => {
    const options = parseArgs(['-s']);
    assert.equal(options.stdout, true);
  });

  test('parses --out flag with value', () => {
    const options = parseArgs(['--out', 'output.md']);
    assert.equal(options.out, 'output.md');
  });

  test('parses -o flag with value', () => {
    const options = parseArgs(['-o', 'output.md']);
    assert.equal(options.out, 'output.md');
  });

  test('parses --out=value format', () => {
    const options = parseArgs(['--out=output.md']);
    assert.equal(options.out, 'output.md');
  });

  test('parses --max-lines flag with value', () => {
    const options = parseArgs(['--max-lines', '300']);
    assert.equal(options.maxLines, 300);
  });

  test('parses --max-lines=value format', () => {
    const options = parseArgs(['--max-lines=500']);
    assert.equal(options.maxLines, 500);
  });

  test('rejects invalid --max-lines values', () => {
    const options = parseArgs(['--max-lines', 'abc']);
    assert.ok(options._unknown.length > 0, 'Should report error for non-numeric max-lines');
  });

  test('parses --no-file-context flag', () => {
    const options = parseArgs(['--no-file-context']);
    assert.equal(options.fileContext, false);
  });

  test('parses --no-redact flag', () => {
    const options = parseArgs(['--no-redact']);
    assert.equal(options.redact, false);
  });

  test('parses --include flag with comma-separated values', () => {
    const options = parseArgs(['--include', 'package.json,README.md,tsconfig.json']);
    assert.deepEqual(options.include, ['package.json', 'README.md', 'tsconfig.json']);
  });

  test('parses --include=value format', () => {
    const options = parseArgs(['--include=package.json,README.md']);
    assert.deepEqual(options.include, ['package.json', 'README.md']);
  });

  test('parses --help flag', () => {
    const options = parseArgs(['--help']);
    assert.equal(options.help, true);
  });

  test('parses -h flag', () => {
    const options = parseArgs(['-h']);
    assert.equal(options.help, true);
  });

  test('parses --version flag', () => {
    const options = parseArgs(['--version']);
    assert.equal(options.version, true);
  });

  test('parses -v flag', () => {
    const options = parseArgs(['-v']);
    assert.equal(options.version, true);
  });

  test('handles combined short flags', () => {
    const options = parseArgs(['-Ssm', 'pr']);
    assert.equal(options.staged, true);
    assert.equal(options.stdout, true);
    assert.equal(options.mode, 'pr');
  });

  test('handles combined short flags with values at end', () => {
    const options = parseArgs(['-b', 'main', '-o', 'out.md']);
    assert.equal(options.base, 'main');
    assert.equal(options.out, 'out.md');
  });

  test('reports unknown flags', () => {
    const options = parseArgs(['--unknown-flag']);
    assert.ok(options._unknown.length > 0, 'Should report unknown flag');
    assert.ok(options._unknown[0].includes('unknown-flag'), 'Error should mention the flag');
  });

  test('reports unknown short flags', () => {
    const options = parseArgs(['-x']);
    assert.ok(options._unknown.length > 0, 'Should report unknown short flag');
  });

  test('reports missing required values', () => {
    const options = parseArgs(['--base']);
    assert.ok(options._unknown.length > 0, 'Should report missing value for --base');
  });

  test('defaults to review mode when not specified', () => {
    const options = parseArgs([]);
    assert.equal(options.mode, 'review');
  });

  test('defaults maxLines to 600', () => {
    const options = parseArgs([]);
    assert.equal(options.maxLines, 600);
  });

  test('defaults fileContext to true', () => {
    const options = parseArgs([]);
    assert.equal(options.fileContext, true);
  });

  test('defaults redact to true', () => {
    const options = parseArgs([]);
    assert.equal(options.redact, true);
  });

  test('handles empty include list', () => {
    const options = parseArgs(['--include', '']);
    assert.deepEqual(options.include, []);
  });

  test('handles include with spaces', () => {
    const options = parseArgs(['--include', ' package.json , README.md ']);
    assert.deepEqual(options.include, ['package.json', 'README.md']);
  });
});

describe('cli.js - generateHelp', () => {
  test('returns help text with version', () => {
    const help = generateHelp();
    assert.ok(help.includes('prpack v'), 'Help should include version');
    assert.ok(help.includes('Usage:'), 'Help should include usage');
    assert.ok(help.includes('--base'), 'Help should document --base');
    assert.ok(help.includes('--staged'), 'Help should document --staged');
    assert.ok(help.includes('--mode'), 'Help should document --mode');
    assert.ok(help.includes('--stdout'), 'Help should document --stdout');
    assert.ok(help.includes('--out'), 'Help should document --out');
    assert.ok(help.includes('--max-lines'), 'Help should document --max-lines');
    assert.ok(help.includes('--no-file-context'), 'Help should document --no-file-context');
    assert.ok(help.includes('--no-redact'), 'Help should document --no-redact');
    assert.ok(help.includes('--include'), 'Help should document --include');
    assert.ok(help.includes('--help'), 'Help should document --help');
    assert.ok(help.includes('--version'), 'Help should document --version');
  });

  test('includes examples', () => {
    const help = generateHelp();
    assert.ok(help.includes('Examples:'), 'Help should include examples');
    assert.ok(help.includes('prpack --staged'), 'Help should include staged example');
    assert.ok(help.includes('prpack --mode pr'), 'Help should include pr mode example');
    assert.ok(help.includes('prpack --mode security'), 'Help should include security mode example');
  });
});

describe('cli.js - generateVersion', () => {
  test('returns version string', () => {
    const version = generateVersion();
    assert.ok(version.startsWith('prpack v'), 'Version should start with prpack v');
    assert.ok(version.match(/prpack v\d+\.\d+\.\d+/), 'Version should match semver pattern');
  });
});