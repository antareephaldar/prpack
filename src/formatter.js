/**
 * Markdown prompt formatter.
 * Builds LLM-optimized Markdown with proper structure, code fences, and mode-specific instructions.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Get version from package.json
 */
function getVersion() {
  try {
    const pkgPath = join(__dirname, '..', 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

/**
 * Truncate text to max lines, keeping first 40% and last 60%.
 * @param {string} text - Input text
 * @param {number} maxLines - Maximum lines
 * @returns {string} Truncated text
 */
export function truncateLines(text, maxLines) {
  if (!text || maxLines <= 0) return text;

  const lines = text.split('\n');
  if (lines.length <= maxLines) return text;

  const firstPart = Math.floor(maxLines * 0.4);
  const lastPart = maxLines - firstPart;
  const truncated = lines.length - maxLines;

  return [
    ...lines.slice(0, firstPart),
    '',
    `[... truncated ${truncated} lines ...]`,
    '',
    ...lines.slice(-lastPart)
  ].join('\n');
}

/**
 * Estimate token count (rough approximation: ~4 chars per token).
 * @param {string} text - Input text
 * @returns {number} Estimated tokens
 */
export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Get language tag for file extension.
 * @param {string} filepath - File path
 * @returns {string} Language identifier
 */
export function getLanguageTag(filepath) {
  const ext = filepath.split('.').pop()?.toLowerCase();
  const langMap = {
    js: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'toml',
    py: 'python',
    rs: 'rust',
    go: 'go',
    java: 'java',
    kt: 'kotlin',
    cpp: 'cpp',
    cc: 'cpp',
    cxx: 'cpp',
    c: 'c',
    h: 'c',
    hpp: 'cpp',
    cs: 'csharp',
    php: 'php',
    rb: 'ruby',
    sh: 'bash',
    bash: 'bash',
    zsh: 'bash',
    fish: 'bash',
    ps1: 'powershell',
    sql: 'sql',
    html: 'html',
    css: 'css',
    scss: 'scss',
    sass: 'sass',
    less: 'less',
    vue: 'vue',
    svelte: 'svelte',
    md: 'markdown',
    markdown: 'markdown',
    txt: 'text',
    xml: 'xml',
    dockerfile: 'dockerfile',
    tf: 'hcl',
    hcl: 'hcl',
    lock: 'text'
  };
  return langMap[ext] || 'text';
}

/**
 * Format file size in human readable format.
 * @param {number} bytes - Size in bytes
 * @returns {string} Formatted size
 */
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/**
 * Build the metadata summary table.
 * @param {Object} gitContext - Git context
 * @param {Object} envContext - Environment context
 * @param {Object} options - CLI options
 * @returns {string} Markdown table
 */
function buildMetadataTable(gitContext, envContext, options) {
  const rows = [];

  rows.push('| Property | Value |');
  rows.push('|----------|-------|');
  rows.push(`| Current Branch | \`${gitContext.currentBranch}\` |`);
  rows.push(`| Base Branch | \`${gitContext.baseBranch || 'N/A (working tree)'}\` |`);
  rows.push(`| Staged Only | ${gitContext.staged ? 'Yes' : 'No'} |`);
  rows.push(`| Mode | ${options.mode} |`);
  rows.push(`| Commits Since Base | ${gitContext.commitHistory?.length || 0} |`);
  rows.push(`| Modified Files | ${gitContext.modifiedFiles?.length || 0} |`);
  rows.push(`| Staged Files | ${gitContext.status?.staged?.length || 0} |`);
  rows.push(`| Untracked Files | ${gitContext.status?.untracked?.length || 0} |`);

  if (gitContext.diffStat) {
    const statLines = gitContext.diffStat.split('\n').filter(l => l.trim());
    const lastLine = statLines[statLines.length - 1];
    rows.push(`| Diff Stat | ${lastLine.replace(/\|/g, '\\|')} |`);
  }

  if (envContext.env) {
    rows.push(`| Platform | ${envContext.env.platform} (${envContext.env.arch}) |`);
    rows.push(`| Node.js | ${envContext.env.nodeVersion} |`);
    rows.push(`| Shell | ${envContext.env.shell} |`);
  }

  if (envContext.manifests?.packageJson) {
    const pkg = envContext.manifests.packageJson;
    rows.push(`| Project Name | ${pkg.name || 'N/A'} |`);
    rows.push(`| Project Version | ${pkg.version || 'N/A'} |`);
    rows.push(`| Package Manager | ${pkg.packageManager || 'npm'} |`);
  }

  return rows.join('\n');
}

/**
 * Build commit history section.
 * @param {string[]} commits - Commit history
 * @returns {string} Markdown section
 */
function buildCommitSection(commits) {
  if (!commits || commits.length === 0) return '';

  const lines = ['## Commit History', ''];
  lines.push('```text');
  for (const commit of commits) {
    lines.push(commit);
  }
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

/**
 * Build unified diff section.
 * @param {string} diff - Unified diff
 * @param {number} maxLines - Max lines
 * @returns {string} Markdown section
 */
function buildDiffSection(diff, maxLines) {
  if (!diff) return '';

  const truncated = truncateLines(diff, maxLines);

  const lines = ['## Unified Diff', ''];
  lines.push('```diff');
  lines.push(truncated);
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

/**
 * Build file contents section.
 * @param {Object} fileContents - Map of file -> content
 * @param {number} maxLines - Max lines per file
 * @returns {string} Markdown section
 */
function buildFileContentsSection(fileContents, maxLines) {
  if (!fileContents || Object.keys(fileContents).length === 0) return '';

  const lines = ['## Modified File Contents (Full Context)', ''];

  for (const [file, content] of Object.entries(fileContents)) {
    const lang = getLanguageTag(file);
    const truncated = truncateLines(content, maxLines);
    const lineCount = content.split('\n').length;

    lines.push(`### \`${file}\` (${lineCount} lines)`);
    lines.push('');
    lines.push(`\`\`\`${lang}`);
    lines.push(truncated);
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Build project manifest section.
 * @param {Object} manifests - Project manifests
 * @returns {string} Markdown section
 */
function buildManifestSection(manifests) {
  if (!manifests || Object.keys(manifests).length === 0) return '';

  const lines = ['## Project Manifests', ''];

  for (const [name, manifest] of Object.entries(manifests)) {
    lines.push(`### ${name}`);
    lines.push('');
    lines.push('```json');
    lines.push(JSON.stringify(manifest, null, 2));
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Get mode-specific instructions.
 * @param {string} mode - Review mode
 * @returns {string} Instructions markdown
 */
function getModeInstructions(mode) {
  const baseInstructions = `
---

## Instructions for AI Review

You are an expert software engineer. Analyze the provided code changes and context thoroughly.
Return your findings in the following format:

### Summary
A brief 2-3 sentence overview of the changes and your overall assessment.

### Findings
For each finding, use this format:
- **File**: \`path/to/file.ext\` (line N)
- **Severity**: Critical | High | Medium | Low | Info
- **Category**: Bug | Security | Performance | Maintainability | Style | Testing
- **Issue**: Clear description of the problem
- **Suggestion**: Specific, actionable fix with code example if applicable

### Edge Cases & Risks
List any edge cases, race conditions, or potential failure modes not covered by tests.

### Test Plan Recommendations
Specific test cases that should be added or verified.
`;

  switch (mode) {
    case 'pr':
      return `
---

## Instructions for AI: Generate GitHub PR Description

Generate a production-ready GitHub Pull Request description with the following sections:

### PR Title
A concise, conventional commit style title (e.g., "feat: add user authentication middleware")

### Summary
2-3 paragraphs describing what this PR does, why it's needed, and the approach taken.

### Changes
Bullet list of key changes with file references.

### Checklist
- [ ] Tests pass
- [ ] Documentation updated
- [ ] No breaking changes (or breaking changes documented)
- [ ] Security considerations addressed
- [ ] Performance impact assessed

### Test Plan
Specific steps to verify the changes work correctly.

### Screenshots/Logs (if applicable)
Placeholders for visual changes.
`;

    case 'security':
      return `
---

## Instructions for AI: Deep Security Audit

Perform a comprehensive security audit focusing on:

### Authentication & Authorization
- Broken authentication, session management, privilege escalation
- JWT handling, token validation, OAuth flows

### Injection Risks
- SQL/NoSQL injection, command injection, LDAP injection
- XSS (reflected, stored, DOM-based), template injection

### Secret Exposure
- Hardcoded secrets, API keys in code/config, .env leakage
- Logging of sensitive data

### Race Conditions & Concurrency
- TOCTOU, double-spend, nonce reuse, cache stampede

### Cryptographic Issues
- Weak algorithms, improper IV/nonce usage, hardcoded keys
- Certificate validation, TLS configuration

### Input Validation & Output Encoding
- Path traversal, SSRF, XXE, deserialization vulnerabilities
- Proper encoding for context (HTML, JS, SQL, Shell)

### Dependencies & Supply Chain
- Known CVEs, transitive dependency risks, typo-squatting

For each finding, provide:
- **File**: \`path/to/file.ext\` (line N)
- **Severity**: Critical | High | Medium | Low
- **CWE**: CWE-ID if applicable
- **Impact**: Concrete exploit scenario
- **Remediation**: Specific fix with code example
`;

    case 'review':
    default:
      return baseInstructions;
  }
}

/**
 * Build the complete Markdown prompt.
 * @param {Object} gitContext - Git context
 * @param {Object} envContext - Environment context
 * @param {Object} options - CLI options
 * @param {Object} redactionInfo - Redaction info { totalRedacted, redactedTypes, warning }
 * @returns {string} Complete Markdown prompt
 */
export function buildPrompt(gitContext, envContext, options, redactionInfo = {}) {
  const version = getVersion();
  const lines = [];

  // Header
  lines.push(`# PRPack Code Review Bundle v${version}`);
  lines.push('');
  lines.push(`> Generated by [prpack](https://github.com/AntareepHaldar/prpack) — Zero-dependency CLI for LLM-ready code review prompts`);
  lines.push('');

  // Redaction warning if any
  if (redactionInfo.warning) {
    lines.push(`> ${redactionInfo.warning}`);
    lines.push('');
  }

  // Metadata table
  lines.push('## Metadata Summary');
  lines.push('');
  lines.push(buildMetadataTable(gitContext, envContext, options));
  lines.push('');

  // Commit history
  lines.push(buildCommitSection(gitContext.commitHistory));

  // Unified diff
  lines.push(buildDiffSection(gitContext.unifiedDiff, options.maxLines));

  // File contents (if enabled)
  if (options.fileContext !== false && gitContext.fileContents) {
    lines.push(buildFileContentsSection(gitContext.fileContents, options.maxLines));
  }

  // Project manifests
  if (envContext.manifests) {
    lines.push(buildManifestSection(envContext.manifests));
  }

  // Mode-specific instructions
  lines.push(getModeInstructions(options.mode));

  // Token estimation
  const fullText = lines.join('\n');
  const tokens = estimateTokens(fullText);
  lines.push('');
  lines.push('---');
  lines.push(`*Estimated token count: ~${tokens.toLocaleString()}*`);

  return lines.join('\n');
}