/**
 * Multi-layer secret and PII redaction engine.
 * Layer 1: .env file awareness
 * Layer 2: Regex pattern matching for common secret formats
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Layer 1: Parse .env files and collect secret values.
 * @param {string} cwd - Current working directory
 * @returns {Map<string, string>} Map of secret value -> type label
 */
function collectEnvSecrets(cwd) {
  const secrets = new Map();
  const envFiles = ['.env', '.env.local', '.env.development', '.env.production'];

  for (const envFile of envFiles) {
    const filepath = join(cwd, envFile);
    if (!existsSync(filepath)) continue;

    try {
      const content = readFileSync(filepath, 'utf-8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const eqIndex = trimmed.indexOf('=');
        if (eqIndex === -1) continue;

        const key = trimmed.slice(0, eqIndex).trim();
        let value = trimmed.slice(eqIndex + 1).trim();

        // Remove surrounding quotes
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }

        // Skip empty values, short placeholders (< 4 chars), or booleans
        if (!value) continue;
        if (value.length < 4) continue;
        if (value === 'true' || value === 'false') continue;
        if (value === 'TRUE' || value === 'FALSE') continue;

        // Store with type label
        const upperKey = key.toUpperCase();
        let type = 'SECRET';
        if (upperKey.includes('KEY') || upperKey.includes('SECRET') || upperKey.includes('TOKEN') ||
            upperKey.includes('PASSWORD') || upperKey.includes('PASS') || upperKey.includes('PWD')) {
          type = 'CREDENTIAL';
        } else if (upperKey.includes('API')) {
          type = 'API_KEY';
        } else if (upperKey.includes('DB') || upperKey.includes('DATABASE') || upperKey.includes('CONNECTION')) {
          type = 'DATABASE_URL';
        }

        secrets.set(value, type);
      }
    } catch {
      // Ignore read errors
    }
  }

  return secrets;
}

/**
 * Layer 2: Regex patterns for common secret formats.
 * Returns array of { pattern, type, replacement } objects.
 * @returns {Object[]}
 */
function getRedactionPatterns() {
  return [
    // Bearer tokens in headers (before provider keys so 'Bearer sk-...' redacts as one unit)
    { pattern: /\b(Authorization:\s*Bearer\s+[A-Za-z0-9._\-]{10,})\b/g, type: 'BEARER_TOKEN', replacement: 'Authorization: Bearer [REDACTED:BEARER_TOKEN]' },
    { pattern: /\b(Bearer\s+[A-Za-z0-9._\-]{10,})\b/g, type: 'BEARER_TOKEN', replacement: '[REDACTED:BEARER_TOKEN]' },

    // AWS Access Key ID (AKIA...)
    { pattern: /\b(AKIA[0-9A-Z]{16})\b/g, type: 'AWS_ACCESS_KEY', replacement: '[REDACTED:AWS_ACCESS_KEY]' },

    // AWS Secret Access Key — only in an explicit secret context to avoid
    // redacting ordinary 40-char tokens/hashes (false positives).
    { pattern: /\b(?:aws_secret_access_key|secret[_-]?access[_-]?key)\s*[:=]\s*['"]?([A-Za-z0-9/+=]{40})['"]?/gi, type: 'AWS_SECRET_KEY', replacement: '[REDACTED:AWS_SECRET_KEY]' },

    // GitHub tokens (ghp_, gho_, ghu_, ghs_, github_pat_) — lengths vary; use permissive minimums before generic patterns.
    { pattern: /\b(ghp_[A-Za-z0-9]{20,})\b/g, type: 'GITHUB_TOKEN', replacement: '[REDACTED:GITHUB_TOKEN]' },
    { pattern: /\b(gho_[A-Za-z0-9]{20,})\b/g, type: 'GITHUB_TOKEN', replacement: '[REDACTED:GITHUB_TOKEN]' },
    { pattern: /\b(ghu_[A-Za-z0-9]{20,})\b/g, type: 'GITHUB_TOKEN', replacement: '[REDACTED:GITHUB_TOKEN]' },
    { pattern: /\b(ghs_[A-Za-z0-9]{20,})\b/g, type: 'GITHUB_TOKEN', replacement: '[REDACTED:GITHUB_TOKEN]' },
    { pattern: /\b(github_pat_[A-Za-z0-9_]{22,})\b/g, type: 'GITHUB_PAT', replacement: '[REDACTED:GITHUB_PAT]' },

    // Anthropic API keys (sk-ant-...) — must precede generic sk- pattern
    { pattern: /\b(sk-ant-[A-Za-z0-9_-]{20,})\b/g, type: 'ANTHROPIC_KEY', replacement: '[REDACTED:ANTHROPIC_KEY]' },

    // OpenRouter API keys (sk-or-...) — must precede generic sk- pattern
    { pattern: /\b(sk-or-[A-Za-z0-9_-]{20,})\b/g, type: 'OPENROUTER_KEY', replacement: '[REDACTED:OPENROUTER_KEY]' },

    // OpenAI API keys (sk-..., sk-proj-...)
    { pattern: /\b(sk-proj-[A-Za-z0-9_-]{20,})\b/g, type: 'OPENAI_KEY', replacement: '[REDACTED:OPENAI_KEY]' },
    { pattern: /\b(sk-[A-Za-z0-9]{20,})\b/g, type: 'OPENAI_KEY', replacement: '[REDACTED:OPENAI_KEY]' },

    // Stripe keys (sk_live_, rk_live_, sk_test_, pk_live_ is publishable — still redact live secrets)
    { pattern: /\b(sk_live_[A-Za-z0-9]{16,})\b/g, type: 'STRIPE_SECRET_KEY', replacement: '[REDACTED:STRIPE_SECRET_KEY]' },
    { pattern: /\b(rk_live_[A-Za-z0-9]{16,})\b/g, type: 'STRIPE_RESTRICTED_KEY', replacement: '[REDACTED:STRIPE_RESTRICTED_KEY]' },
    { pattern: /\b(sk_test_[A-Za-z0-9]{16,})\b/g, type: 'STRIPE_TEST_KEY', replacement: '[REDACTED:STRIPE_TEST_KEY]' },

    // Slack tokens (xoxb-, xoxp-, xoxa-, xoxr-)
    { pattern: /\b(xox[bpar]-[A-Za-z0-9-]{10,})\b/g, type: 'SLACK_TOKEN', replacement: '[REDACTED:SLACK_TOKEN]' },

    // Google API keys (AIza...)
    { pattern: /\b(AIza[0-9A-Za-z_-]{35})\b/g, type: 'GOOGLE_API_KEY', replacement: '[REDACTED:GOOGLE_API_KEY]' },

    // JWT tokens (eyJ...)
    { pattern: /\b(eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)\b/g, type: 'JWT_TOKEN', replacement: '[REDACTED:JWT_TOKEN]' },

    // Bearer tokens in headers
    { pattern: /\b(Bearer\s+[A-Za-z0-9._-]{20,})\b/g, type: 'BEARER_TOKEN', replacement: '[REDACTED:BEARER_TOKEN]' },
    { pattern: /\b(Authorization:\s*Bearer\s+[A-Za-z0-9._-]{20,})\b/g, type: 'BEARER_TOKEN', replacement: 'Authorization: Bearer [REDACTED:BEARER_TOKEN]' },

    // Database connection strings with passwords
    // postgres://user:pass@host:port/db
    { pattern: /(postgres(?:ql)?:\/\/[^:\s]+:)([^@\s]+)(@[^\s]+)/g, type: 'DATABASE_URL', replacement: '$1[REDACTED:DATABASE_PASSWORD]$3' },
    // mongodb+srv://user:pass@cluster.mongodb.net
    { pattern: /(mongodb(?:\+srv)?:\/\/[^:\s]+:)([^@\s]+)(@[^\s]+)/g, type: 'MONGODB_URL', replacement: '$1[REDACTED:MONGODB_PASSWORD]$3' },
    // mysql://user:pass@host:port/db
    { pattern: /(mysql:\/\/[^:\s]+:)([^@\s]+)(@[^\s]+)/g, type: 'MYSQL_URL', replacement: '$1[REDACTED:MYSQL_PASSWORD]$3' },
    // redis://:pass@host:port
    { pattern: /(redis:\/\/)(?::([^@\s]+))?(@[^\s]+)/g, type: 'REDIS_URL', replacement: '$1:[REDACTED:REDIS_PASSWORD]$3' },
    // Generic URL with password: protocol://user:pass@host
    { pattern: /([a-z]+:\/\/[^:\s]+:)([^@\s]+)(@[^\s]+)/g, type: 'URL_PASSWORD', replacement: '$1[REDACTED:URL_PASSWORD]$3' },

    // SSH / PGP private keys — specific patterns BEFORE the generic private-key pattern
    { pattern: /(-----BEGIN OPENSSH PRIVATE KEY-----[\s\S]*?-----END OPENSSH PRIVATE KEY-----)/g, type: 'SSH_PRIVATE_KEY', replacement: '[REDACTED:SSH_PRIVATE_KEY]' },
    { pattern: /(-----BEGIN PGP PRIVATE KEY BLOCK-----[\s\S]*?-----END PGP PRIVATE KEY BLOCK-----)/g, type: 'PGP_PRIVATE_KEY', replacement: '[REDACTED:PGP_PRIVATE_KEY]' },

    // Private key blocks (generic)
    { pattern: /(-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)/g, type: 'PRIVATE_KEY', replacement: '[REDACTED:PRIVATE_KEY]' }
  ];
}

/**
 * Apply redaction to a text string.
 * @param {string} text - Input text
 * @param {Map<string, string>} envSecrets - Secrets from .env files
 * @param {Object[]} patterns - Regex patterns from getRedactionPatterns()
 * @returns {Object} { redactedText, count }
 */
function applyRedaction(text, envSecrets, patterns) {
  let redactedText = text;
  let count = 0;
  const appliedPatterns = new Set();

  // Layer 1: .env secret values (exact string replacement)
  for (const [secretValue, type] of envSecrets) {
    if (secretValue.length >= 4) {
      // Escape for regex
      const escaped = secretValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'g');
      const matches = redactedText.match(regex);
      if (matches) {
        count += matches.length;
        redactedText = redactedText.replace(regex, `[REDACTED:${type}]`);
        appliedPatterns.add(type);
      }
    }
  }

  // Layer 2: Regex patterns
  for (const { pattern, type, replacement } of patterns) {
    // Avoid re-redacting already redacted content
    const matches = redactedText.match(pattern);
    if (matches) {
      // Filter out matches that are already redacted
      const newMatches = matches.filter(m => !m.includes('[REDACTED:'));
      if (newMatches.length > 0) {
        count += newMatches.length;
        redactedText = redactedText.replace(pattern, replacement);
        appliedPatterns.add(type);
      }
    }
  }

  return { redactedText, count, types: Array.from(appliedPatterns) };
}

/**
 * Redact secrets from all collected text.
 * @param {Object} gitContext - Git context from git.js
 * @param {Object} envContext - Environment context from env-detect.js
 * @param {boolean} enabled - Whether redaction is enabled
 * @returns {Object} { redactedGitContext, redactedEnvContext, totalRedacted, redactedTypes }
 */
export function redactAll(gitContext, envContext, enabled = true) {
  if (!enabled) {
    return {
      gitContext,
      envContext,
      totalRedacted: 0,
      redactedTypes: [],
      warning: '⚠️  Secret redaction disabled (--no-redact). Output may contain sensitive data!'
    };
  }

  const cwd = process.cwd();
  const envSecrets = collectEnvSecrets(cwd);
  const patterns = getRedactionPatterns();

  let totalRedacted = 0;
  const allTypes = new Set();

  // Redact git context fields
  const redactedGitContext = { ...gitContext };

  // Redact commit messages in history
  if (redactedGitContext.commitHistory) {
    const redactedHistory = [];
    for (const commit of redactedGitContext.commitHistory) {
      const { redactedText, count, types } = applyRedaction(commit, envSecrets, patterns);
      totalRedacted += count;
      for (const t of types) allTypes.add(t);
      redactedHistory.push(redactedText);
    }
    redactedGitContext.commitHistory = redactedHistory;
  }

  // Redact unified diff
  if (redactedGitContext.unifiedDiff) {
    const { redactedText, count, types } = applyRedaction(redactedGitContext.unifiedDiff, envSecrets, patterns);
    totalRedacted += count;
    for (const t of types) allTypes.add(t);
    redactedGitContext.unifiedDiff = redactedText;
  }

  // Redact file contents
  if (redactedGitContext.fileContents) {
    const redactedFiles = {};
    for (const [file, content] of Object.entries(redactedGitContext.fileContents)) {
      const { redactedText, count, types } = applyRedaction(content, envSecrets, patterns);
      totalRedacted += count;
      for (const t of types) allTypes.add(t);
      redactedFiles[file] = redactedText;
    }
    redactedGitContext.fileContents = redactedFiles;
  }

  // Redact diff stat
  if (redactedGitContext.diffStat) {
    const { redactedText, count, types } = applyRedaction(redactedGitContext.diffStat, envSecrets, patterns);
    totalRedacted += count;
    for (const t of types) allTypes.add(t);
    redactedGitContext.diffStat = redactedText;
  }

  // Redact environment context (manifest files may contain secrets)
  const redactedEnvContext = { ...envContext };
  if (redactedEnvContext.manifests) {
    const redactedManifests = {};
    for (const [key, manifest] of Object.entries(redactedEnvContext.manifests)) {
      const manifestStr = JSON.stringify(manifest, null, 2);
      const { redactedText, count, types } = applyRedaction(manifestStr, envSecrets, patterns);
      totalRedacted += count;
      for (const t of types) allTypes.add(t);
      try {
        redactedManifests[key] = JSON.parse(redactedText);
      } catch {
        redactedManifests[key] = manifest; // fallback
      }
    }
    redactedEnvContext.manifests = redactedManifests;
  }

  return {
    gitContext: redactedGitContext,
    envContext: redactedEnvContext,
    totalRedacted,
    redactedTypes: Array.from(allTypes),
    warning: totalRedacted > 0 ? `🔒 Redacted ${totalRedacted} potential secret(s): ${Array.from(allTypes).join(', ')}` : null
  };
}