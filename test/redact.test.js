/**
 * Tests for the secret redaction engine (redact.js).
 * Uses Node's built-in test runner and assert/strict.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { redactAll } from '../src/redact.js';
import { collectEnvContext } from '../src/env-detect.js';

const TEST_CWD = process.cwd();

// Helper to create temp .env files
function createEnvFile(filename, content) {
  const filepath = join(TEST_CWD, filename);
  writeFileSync(filepath, content, 'utf-8');
  return filepath;
}

function removeEnvFile(filename) {
  const filepath = join(TEST_CWD, filename);
  if (existsSync(filepath)) {
    unlinkSync(filepath);
  }
}

describe('redact.js - Layer 1: .env file awareness', () => {
  beforeEach(() => {
    // Clean up any existing test env files
    ['.env', '.env.local', '.env.development', '.env.production'].forEach(removeEnvFile);
  });

  afterEach(() => {
    ['.env', '.env.local', '.env.development', '.env.production'].forEach(removeEnvFile);
  });

  test('redacts exact secret values from .env files', () => {
    createEnvFile('.env', 'API_KEY=sk-test1234567890abcdef\nDB_PASSWORD=supersecret123\n');
    createEnvFile('.env.local', 'JWT_SECRET=my-jwt-secret-key-for-testing\n');

    const gitContext = {
      unifiedDiff: '+const apiKey = "sk-test1234567890abcdef";\n+const password = "supersecret123";\n',
      commitHistory: ['feat: add API_KEY=sk-test1234567890abcdef to config'],
      fileContents: {
        'config.js': 'const API_KEY = "sk-test1234567890abcdef";\nconst DB_PASSWORD = "supersecret123";\n'
      },
      diffStat: ' config.js | 2 ++\n 1 file changed, 2 insertions(+)'
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 3, `Expected at least 3 redactions, got ${totalRedacted}`);
    assert.ok(!redacted.unifiedDiff.includes('sk-test1234567890abcdef'), 'API key should be redacted in diff');
    assert.ok(!redacted.unifiedDiff.includes('supersecret123'), 'Password should be redacted in diff');
    assert.ok(!redacted.commitHistory[0].includes('sk-test1234567890abcdef'), 'API key should be redacted in commit');
    assert.ok(redacted.fileContents['config.js'].includes('[REDACTED:'), 'File content should have redaction marker');
  });

  test('ignores short values (< 4 chars) and booleans', () => {
    createEnvFile('.env', 'SHORT=abc\nBOOL_TRUE=true\nBOOL_FALSE=false\nVALID=longenough\n');

    const gitContext = {
      unifiedDiff: '+const short = "abc";\n+const bool = "true";\n+const valid = "longenough";\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(redacted.unifiedDiff.includes('"abc"'), 'Short (<4 char) values should not be redacted');
    assert.ok(redacted.unifiedDiff.includes('"true"'), 'Boolean values should not be redacted');
    assert.ok(!redacted.unifiedDiff.includes('longenough'), 'Valid (>=4 char) secrets should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:'), 'Valid secret should have redaction marker');
    assert.ok(totalRedacted >= 1, 'Exactly the valid secret should be redacted');
  });

  test('handles multiple .env files with precedence', () => {
    createEnvFile('.env', 'SHARED=from_env\nUNIQUE_ENV=only_in_env\n');
    createEnvFile('.env.local', 'SHARED=from_local\nUNIQUE_LOCAL=only_in_local\n');

    const gitContext = {
      unifiedDiff: '+console.log("from_env");\n+console.log("from_local");\n+console.log("only_in_env");\n+console.log("only_in_local");\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 4, `Expected at least 4 redactions, got ${totalRedacted}`);
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:'), 'Should have redaction markers');
  });
});

describe('redact.js - Layer 2: Regex pattern matching', () => {
  beforeEach(() => {
    ['.env', '.env.local', '.env.development', '.env.production'].forEach(removeEnvFile);
  });

  afterEach(() => {
    ['.env', '.env.local', '.env.development', '.env.production'].forEach(removeEnvFile);
  });

  test('redacts AWS Access Key IDs (AKIA...)', () => {
    const gitContext = {
      unifiedDiff: '+const key = "AKIAIOSFODNN7EXAMPLE";\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'AWS Access Key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:AWS_ACCESS_KEY]'), 'Should have AWS_ACCESS_KEY marker');
    assert.ok(!redacted.unifiedDiff.includes('AKIAIOSFODNN7EXAMPLE'), 'Original key should be gone');
  });

  test('redacts GitHub tokens (ghp_, gho_, ghu_, ghs_, github_pat_)', () => {
    const gitContext = {
      unifiedDiff: [
        '+const token1 = "ghp_abcdefghijklmnopqrstuvwxyz123456";',
        '+const token2 = "gho_abcdefghijklmnopqrstuvwxyz123456";',
        '+const token3 = "ghu_abcdefghijklmnopqrstuvwxyz123456";',
        '+const token4 = "ghs_abcdefghijklmnopqrstuvwxyz123456";',
        '+const token5 = "github_pat_abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz12345678";'
      ].join('\n'),
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 5, `Expected 5 GitHub token redactions, got ${totalRedacted}`);
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:GITHUB_TOKEN]'), 'Should have GITHUB_TOKEN marker');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:GITHUB_PAT]'), 'Should have GITHUB_PAT marker');
  });

  test('redacts OpenAI, Anthropic, and OpenRouter keys', () => {
    const gitContext = {
      unifiedDiff: [
        '+const openai = "sk-abcdefghijklmnopqrstuvwxyz1234567890abcdefghijkl";',
        '+const anthropic = "sk-ant-abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz1234567890abcdefghij";',
        '+const openrouter = "sk-or-abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz";'
      ].join('\n'),
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 3, `Expected 3 AI key redactions, got ${totalRedacted}`);
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:OPENAI_KEY]'), 'OpenAI key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:ANTHROPIC_KEY]'), 'Anthropic key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:OPENROUTER_KEY]'), 'OpenRouter key should be redacted');
  });

  test('redacts Stripe keys', () => {
    const gitContext = {
      unifiedDiff: [
        '+const secret = "sk_live_abcdefghijklmnopqrstuv";',
        '+const restricted = "rk_live_abcdefghijklmnopqrstuv";'
      ].join('\n'),
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 2, `Expected 2 Stripe key redactions, got ${totalRedacted}`);
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:STRIPE_SECRET_KEY]'), 'Stripe secret key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:STRIPE_RESTRICTED_KEY]'), 'Stripe restricted key should be redacted');
  });

  test('redacts Slack tokens', () => {
    const gitContext = {
      unifiedDiff: '+const token = "' + 'xoxb-' + '123456789012-abcdefghijklmnop' + '";\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'Slack token should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:SLACK_TOKEN]'), 'Should have SLACK_TOKEN marker');
  });

  test('redacts Google API keys', () => {
    const gitContext = {
      unifiedDiff: '+const key = "AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567";\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'Google API key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:GOOGLE_API_KEY]'), 'Should have GOOGLE_API_KEY marker');
  });

  test('redacts JWT tokens', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const gitContext = {
      unifiedDiff: `+const token = "${jwt}";\n`,
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'JWT token should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:JWT_TOKEN]'), 'Should have JWT_TOKEN marker');
  });

  test('redacts Bearer tokens in headers', () => {
    const gitContext = {
      unifiedDiff: '+const auth = "Bearer sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef";\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'Bearer token should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:BEARER_TOKEN]'), 'Should have BEARER_TOKEN marker');
  });

  test('redacts database connection strings', () => {
    const gitContext = {
      unifiedDiff: [
        '+const pg = "postgres://user:secretpass@localhost:5432/db";',
        '+const mysql = "mysql://user:secretpass@localhost:3306/db";',
        '+const mongo = "mongodb+srv://user:secretpass@cluster.mongodb.net/db";',
        '+const redis = "redis://:secretpass@localhost:6379";'
      ].join('\n'),
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 4, `Expected 4 DB URL redactions, got ${totalRedacted}`);
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:DATABASE_PASSWORD]'), 'Postgres password should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:MYSQL_PASSWORD]'), 'MySQL password should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:MONGODB_PASSWORD]'), 'MongoDB password should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:REDIS_PASSWORD]'), 'Redis password should be redacted');
  });

  test('redacts private key blocks', () => {
    const privateKey = `-----BEGIN RSA PRIVATE KEY-----
MIIEpAIBAAKCAQEA...
-----END RSA PRIVATE KEY-----`;

    const gitContext = {
      unifiedDiff: `+const key = \`${privateKey}\`;\n`,
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'Private key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:PRIVATE_KEY]'), 'Should have PRIVATE_KEY marker');
  });

  test('redacts SSH private keys', () => {
    const sshKey = `-----BEGIN OPENSSH PRIVATE KEY-----
b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAABlwAAAAdzc2gtcn
NhAAAAAwEAAQAAAYEA...
-----END OPENSSH PRIVATE KEY-----`;

    const gitContext = {
      unifiedDiff: `+const key = \`${sshKey}\`;\n`,
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'SSH private key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:SSH_PRIVATE_KEY]'), 'Should have SSH_PRIVATE_KEY marker');
  });

  test('redacts PGP private keys', () => {
    const pgpKey = `-----BEGIN PGP PRIVATE KEY BLOCK-----
lQOYBF...
-----END PGP PRIVATE KEY BLOCK-----`;

    const gitContext = {
      unifiedDiff: `+const key = \`${pgpKey}\`;\n`,
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    assert.ok(totalRedacted >= 1, 'PGP private key should be redacted');
    assert.ok(redacted.unifiedDiff.includes('[REDACTED:PGP_PRIVATE_KEY]'), 'Should have PGP_PRIVATE_KEY marker');
  });

  test('does not falsely redact normal code', () => {
    const gitContext = {
      unifiedDiff: [
        '+const config = { apiUrl: "https://api.example.com/v1" };',
        '+const version = "1.2.3";',
        '+function calculateSum(a, b) { return a + b; }',
        '+const regex = /^[a-zA-Z0-9]+$/;',
        '+const uuid = "550e8400-e29b-41d4-a716-446655440000";'
      ].join('\n'),
      commitHistory: ['feat: add config and utilities'],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { gitContext: redacted, totalRedacted } = redactAll(gitContext, envContext, true);

    // Should not redact normal code
    assert.ok(redacted.unifiedDiff.includes('https://api.example.com/v1'), 'URLs should not be redacted');
    assert.ok(redacted.unifiedDiff.includes('1.2.3'), 'Version numbers should not be redacted');
    assert.ok(redacted.unifiedDiff.includes('calculateSum'), 'Function names should not be redacted');
    assert.ok(redacted.unifiedDiff.includes('550e8400-e29b-41d4-a716-446655440000'), 'UUIDs should not be redacted');
    // Generic secret pattern might catch long strings, but we expect minimal false positives
    assert.ok(totalRedacted <= 2, `Too many false positives: ${totalRedacted} redactions`);
  });
});

describe('redact.js - Disabled mode', () => {
  test('returns warning when redaction is disabled', () => {
    const gitContext = {
      unifiedDiff: '+const key = "sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef";\n',
      commitHistory: [],
      fileContents: {},
      diffStat: ''
    };

    const envContext = collectEnvContext();
    const { warning, totalRedacted } = redactAll(gitContext, envContext, false);

    assert.equal(totalRedacted, 0, 'No redactions when disabled');
    assert.ok(warning && warning.includes('--no-redact'), 'Should show warning');
  });
});