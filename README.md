# prpack

<p align="center">
  <strong>Bundle your branch diff, commits, and modified files into a secret-redacted, paste-ready LLM code review & PR prompt in one command.</strong>
</p>

<p align="center">
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg" alt="Node Version"></a>
  <a href="https://www.npmjs.com/package/prpack"><img src="https://img.shields.io/badge/dependencies-zero-brightgreen.svg" alt="Zero Dependencies"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License"></a>
  <a href="https://github.com/antareephaldar/prpack/actions"><img src="https://github.com/antareephaldar/prpack/workflows/CI/badge.svg" alt="CI Status"></a>
</p>

---

## The Problem

**Pasting raw git diffs into LLMs gives shallow reviews.**
- Diffs lack surrounding context (imports, type definitions, related functions)
- LLMs can't see the full picture → miss bugs, edge cases, architectural issues
- Manual copy-pasting is tedious and error-prone

**Manual copy-pasting risks leaking secrets.**
- `.env` files, API keys, database URLs, JWT tokens accidentally pasted
- No automated redaction → security incidents

## The Cure

**prpack** solves both problems in one zero-dependency command:

| Feature | Benefit |
|---------|---------|
| 📦 **Full file context** | Includes complete modified source files (not just diff hunks) so LLMs understand surrounding code |
| 🔒 **Automatic secret redaction** | 2-layer sanitizer: `.env` value extraction + 15+ regex patterns for API keys, tokens, DB URLs, private keys |
| 🎯 **Three review modes** | `review` (senior engineer), `pr` (GitHub PR description), `security` (deep audit) |
| 📋 **Clipboard + file + stdout** | Flexible output: copy to clipboard, save to file, or pipe to stdout |
| ⚡ **Zero dependencies** | Pure Node.js built-ins — no `npm install`, no supply chain risk |
| 🪟 **Cross-platform** | Works on Windows, macOS, Linux with proper Unicode/emoji support |

---

## Quick Start

```bash
# Default: review mode, auto-detect base branch, copy to clipboard
npx @antareephaldar/prpack

# Review only staged changes
npx @antareephaldar/prpack --staged

# Generate a GitHub PR description
npx @antareephaldar/prpack --mode pr --stdout

# Deep security audit
npx @antareephaldar/prpack --mode security -o audit.md

# Compare against a specific branch
npx @antareephaldar/prpack --base develop --max-lines 300

# Include extra config files
npx @antareephaldar/prpack --include package.json,README.md,tsconfig.json

# Debug: show raw output without redaction
npx @antareephaldar/prpack --no-redact --stdout
```

---

## Installation

```bash
# Run directly (no install needed)
npx @antareephaldar/prpack

# Or install globally
npm i -g prpack
prpack
```

**Requirements:** Node.js ≥ 18, Git in PATH

---

## CLI Options

| Flag | Short | Description |
|------|-------|-------------|
| `--base <branch>` | `-b` | Compare against specific base branch/ref (default: auto-detect `main`/`master`, fallback to `HEAD~1` or working tree) |
| `--staged` | `-S` | Review only staged changes (`git diff --cached`) |
| `--mode <review\|pr\|security>` | `-m` | Prompt mode (default: `review`) |
| `--stdout` | `-s` | Print Markdown to stdout instead of clipboard |
| `--out <filepath>` | `-o` | Save Markdown to file (e.g., `prpack.md`) |
| `--max-lines <n>` | | Truncate sections to `n` lines (keeps first 40% + last 60%; default: 600) |
| `--no-file-context` | | Exclude full file contents, only include unified diff |
| `--no-redact` | | Disable secret redaction (shows warning) |
| `--include <files>` | | Comma-separated extra files to include in full |
| `--help` | `-h` | Show help |
| `--version` | `-v` | Print version |

### Modes

| Mode | Purpose | Output |
|------|---------|--------|
| `review` | Senior engineer code review — bugs, edge cases, logic flaws | Structured findings with file/line references, edge cases, test plan |
| `pr` | Generate GitHub PR description | Title, summary, changes, checklist, test plan |
| `security` | Deep security audit | Auth flaws, injection risks, secret exposure, race conditions, crypto issues, CWE references |

---

## Security & Secret Redaction

prpack uses a **two-layer redaction engine** that runs on all collected text (diffs, file contents, commit messages, config files):

### Layer 1: `.env` Awareness
Reads `.env`, `.env.local`, `.env.development`, `.env.production` from the working directory. Parses every `KEY=VALUE` pair and redacts **exact occurrences** of those values anywhere in the output.

- Ignores empty values, short placeholders (< 4 chars), and booleans (`true`/`false`)
- Classifies secrets by key name: `CREDENTIAL`, `API_KEY`, `DATABASE_URL`, `SECRET`

### Layer 2: Regex Pattern Matching
Detects and redacts 15+ secret formats:

| Pattern | Example | Redaction |
|---------|---------|-----------|
| AWS Access Key | `AKIAIOSFODNN7EXAMPLE` | `[REDACTED:AWS_ACCESS_KEY]` |
| AWS Secret Key | `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` | `[REDACTED:AWS_SECRET_KEY]` |
| GitHub Token | `ghp_abcdefghijklmnopqrstuvwxyz123456` | `[REDACTED:GITHUB_TOKEN]` |
| GitHub PAT | `github_pat_abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz12345678` | `[REDACTED:GITHUB_PAT]` |
| OpenAI Key | `sk-abcdefghijklmnopqrstuvwxyz1234567890abcdef` | `[REDACTED:OPENAI_KEY]` |
| Anthropic Key | `sk-ant-abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz1234567890abcdefghij` | `[REDACTED:ANTHROPIC_KEY]` |
| OpenRouter Key | `sk-or-abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz` | `[REDACTED:OPENROUTER_KEY]` |
| Stripe Secret | `sk_live_abcdefghijklmnopqrstuv` | `[REDACTED:STRIPE_SECRET_KEY]` |
| Stripe Restricted | `rk_live_abcdefghijklmnopqrstuv` | `[REDACTED:STRIPE_RESTRICTED_KEY]` |
| Slack Token | `xoxb-<12-digit>-<16-char>` | `[REDACTED:SLACK_TOKEN]` |
| Google API Key | `AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234567` | `[REDACTED:GOOGLE_API_KEY]` |
| JWT Token | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...` | `[REDACTED:JWT_TOKEN]` |
| Bearer Token | `Bearer sk-abcdefghijklmnopqrstuvwxyz123456` | `[REDACTED:BEARER_TOKEN]` |
| Database URLs | `postgres://user:pass@host/db` | Password portion redacted |
| Private Keys | `-----BEGIN RSA PRIVATE KEY-----...` | `[REDACTED:PRIVATE_KEY]` |
| SSH Keys | `-----BEGIN OPENSSH PRIVATE KEY-----...` | `[REDACTED:SSH_PRIVATE_KEY]` |
| PGP Keys | `-----BEGIN PGP PRIVATE KEY BLOCK-----...` | `[REDACTED:PGP_PRIVATE_KEY]` |

**Output:** `🔒 Redacted N potential secret(s): AWS_ACCESS_KEY, GITHUB_TOKEN, ...`

---

## Sample Output

```markdown
# PRPack Code Review Bundle v1.0.0

> Generated by prpack — Zero-dependency CLI for LLM-ready code review prompts

🔒 Redacted 2 potential secret(s): AWS_ACCESS_KEY, GITHUB_TOKEN

## Metadata Summary

| Property | Value |
|----------|-------|
| Current Branch | `feature/auth` |
| Base Branch | `main` |
| Staged Only | No |
| Mode | review |
| Commits Since Base | 3 |
| Modified Files | 4 |
| Staged Files | 0 |
| Untracked Files | 1 |
| Diff Stat |  src/auth.js \| 25 ++++++++++++++++++++\n 1 file changed, 25 insertions(+) |
| Platform | linux (x64) |
| Node.js | v20.10.0 |
| Shell | bash |
| Project Name | my-app |
| Project Version | 1.2.0 |

## Commit History

```text
a1b2c3d feat: add JWT authentication middleware
e4f5g6h feat: add login endpoint
i7j8k9l fix: handle token refresh edge case
```

## Unified Diff

```diff
diff --git a/src/auth.js b/src/auth.js
+const jwt = require('jsonwebtoken');
+const AWS_KEY = '[REDACTED:AWS_ACCESS_KEY]';
+
+function generateToken(user) {
+  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '1h' });
+}
```

## Modified File Contents (Full Context)

### `src/auth.js` (45 lines)

```javascript
const jwt = require('jsonwebtoken');
const AWS_KEY = '[REDACTED:AWS_ACCESS_KEY]';

function generateToken(user) {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function verifyToken(token) {
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return null;
  }
}

module.exports = { generateToken, verifyToken };
```

## Project Manifests

### package.json

```json
{
  "name": "my-app",
  "version": "1.2.0",
  "scripts": {
    "test": "node --test",
    "start": "node server.js"
  },
  "dependencies": {
    "jsonwebtoken": "^9.0.0"
  },
  "devDependencies": {}
}
```

---

## Instructions for AI Review

You are an expert software engineer. Analyze the provided code changes and context thoroughly.
Return your findings in the following format:

### Summary
A brief 2-3 sentence overview of the changes and your overall assessment.

### Findings
For each finding, use this format:
- **File**: `path/to/file.ext` (line N)
- **Severity**: Critical | High | Medium | Low | Info
- **Category**: Bug | Security | Performance | Maintainability | Style | Testing
- **Issue**: Clear description of the problem
- **Suggestion**: Specific, actionable fix with code example if applicable

### Edge Cases & Risks
List any edge cases, race conditions, or potential failure modes not covered by tests.

### Test Plan Recommendations
Specific test cases that should be added or verified.

---

*Estimated token count: ~3,247*
```

---

## How It Works

```
┌─────────────────────────────────────────────────────────────────┐
│                        prpack                                    │
├─────────────────────────────────────────────────────────────────┤
│  1. Git Context Collection                                       │
│     ├── Current branch, base branch detection                    │
│     ├── Commit history (git log --oneline)                       │
│     ├── Status (modified, staged, untracked)                     │
│     ├── Unified diff (git diff --stat, git diff)                 │
│     └── Full file contents (excludes lockfiles, binaries, >400L)│
├─────────────────────────────────────────────────────────────────┤
│  2. Environment Detection                                        │
│     ├── OS, arch, Node version, shell                            │
│     └── Project manifests (package.json, requirements.txt, etc.) │
├─────────────────────────────────────────────────────────────────┤
│  3. Secret Redaction (2-layer)                                   │
│     ├── Layer 1: .env value extraction                           │
│     └── Layer 2: 15+ regex patterns                              │
├─────────────────────────────────────────────────────────────────┤
│  4. Markdown Formatting                                          │
│     ├── Metadata table                                           │
│     ├── Commit history                                           │
│     ├── Unified diff                                             │
│     ├── Full file contents (fenced with language tags)           │
│     ├── Project manifests                                        │
│     └── Mode-specific instructions                               │
├─────────────────────────────────────────────────────────────────┤
│  5. Output                                                       │
│     ├── Clipboard (cross-platform: PowerShell/pbcopy/wl-copy)    │
│     ├── File (--out)                                             │
│     └── Stdout (--stdout)                                        │
└─────────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
prpack/
├── bin/
│   └── prpack.js          # CLI entry point
├── src/
│   ├── cli.js             # Argument parser
│   ├── git.js             # Git context collector
│   ├── env-detect.js      # Environment & manifest detector
│   ├── redact.js          # Secret redaction engine
│   ├── formatter.js       # Markdown prompt builder
│   ├── clipboard.js       # Cross-platform clipboard
│   └── index.js           # Main orchestrator
├── test/
│   ├── redact.test.js     # Redaction unit tests
│   ├── cli.test.js        # CLI parser tests
│   ├── formatter.test.js  # Formatter tests
│   └── integration.test.js# End-to-end CLI tests
├── .github/workflows/
│   └── ci.yml             # CI (Node 18/20/22 × Ubuntu/Windows/macOS)
├── package.json
├── LICENSE
├── .gitignore
└── README.md
```

---

## Development

```bash
# Clone
git clone https://github.com/antareephaldar/prpack.git
cd prpack

# Run tests
node --test

# Run with watch mode
node --test --watch

# Lint (syntax check)
node --check bin/prpack.js src/**/*.js test/**/*.js

# Test CLI locally
node ./bin/prpack.js --help
node ./bin/prpack.js --stdout
```

---

## CI/CD

GitHub Actions runs on every push/PR:
- **Matrix**: Node 18, 20, 22 × Ubuntu, Windows, macOS
- **Timeout**: 10 minutes per job (prevents macOS queue hangs)
- **Steps**: Syntax check → Unit tests → Integration tests → CLI verification

---

## License

MIT © 2026 [Antareep Haldar](https://github.com/antareephaldar)

---

## Contributing

Issues and PRs welcome! Please read the [contributing guidelines](CONTRIBUTING.md) first (TODO).

---

<p align="center">
  Made with ❤️ for developers who want better AI code reviews.
</p>