/**
 * Zero-dependency CLI argument parser for prpack.
 * Supports all required flags with proper validation and help output.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Read version from package.json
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
 * Parse command line arguments into a structured options object.
 * @param {string[]} args - Process.argv slice(2)
 * @returns {Object} Parsed options
 */
export function parseArgs(args = []) {
  const options = {
    base: null,
    staged: false,
    mode: 'review',
    stdout: false,
    out: null,
    maxLines: 600,
    fileContext: true,
    redact: true,
    include: [],
    help: false,
    version: false,
    _unknown: []
  };

  const validModes = ['review', 'pr', 'security'];
  let i = 0;

  while (i < args.length) {
    const arg = args[i];

    // Handle --flag=value format
    if (arg.startsWith('--')) {
      const [flag, ...valueParts] = arg.slice(2).split('=');
      const value = valueParts.join('=');

      switch (flag) {
        case 'base':
        case 'b':
          if (value) {
            options.base = value;
          } else if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
            options.base = args[++i];
          } else {
            options._unknown.push(`--base requires a value`);
          }
          break;
        case 'staged':
        case 'S':
          options.staged = true;
          break;
        case 'mode':
        case 'm':
          if (value) {
            if (!validModes.includes(value)) {
              options._unknown.push(`--mode value must be one of: ${validModes.join(', ')}`);
            }
            options.mode = value;
          } else if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
            const modeVal = args[++i];
            if (!validModes.includes(modeVal)) {
              options._unknown.push(`--mode value must be one of: ${validModes.join(', ')}`);
            }
            options.mode = modeVal;
          } else {
            options._unknown.push(`--mode requires a value`);
          }
          break;
        case 'stdout':
        case 's':
          options.stdout = true;
          break;
        case 'out':
        case 'o':
          if (value) {
            options.out = value;
          } else if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
            options.out = args[++i];
          } else {
            options._unknown.push(`--out requires a filepath`);
          }
          break;
        case 'max-lines':
          if (value) {
            const num = parseInt(value, 10);
            if (isNaN(num) || num < 1) {
              options._unknown.push(`--max-lines must be a positive integer`);
            }
            options.maxLines = num;
          } else if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
            const num = parseInt(args[++i], 10);
            if (isNaN(num) || num < 1) {
              options._unknown.push(`--max-lines must be a positive integer`);
            }
            options.maxLines = num;
          } else {
            options._unknown.push(`--max-lines requires a value`);
          }
          break;
        case 'no-file-context':
          options.fileContext = false;
          break;
        case 'no-redact':
          options.redact = false;
          break;
        case 'include':
          if (value) {
            options.include = value.split(',').map(s => s.trim()).filter(Boolean);
          } else if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
            options.include = args[++i].split(',').map(s => s.trim()).filter(Boolean);
          } else {
            options._unknown.push(`--include requires a comma-separated list`);
          }
          break;
        case 'help':
        case 'h':
          options.help = true;
          break;
        case 'version':
        case 'v':
          options.version = true;
          break;
        default:
          options._unknown.push(`Unknown flag: --${flag}`);
      }
    } else if (arg.startsWith('-') && arg.length > 1) {
      // Handle short flags like -b, -S, -m, -s, -o, -h, -v
      const shortFlags = arg.slice(1);
      for (const ch of shortFlags) {
        switch (ch) {
          case 'b':
            if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
              options.base = args[++i];
            } else {
              options._unknown.push(`-b requires a value`);
            }
            break;
          case 'S':
            options.staged = true;
            break;
          case 'm':
            if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
              const modeVal = args[++i];
              if (!validModes.includes(modeVal)) {
                options._unknown.push(`-m value must be one of: ${validModes.join(', ')}`);
              }
              options.mode = modeVal;
            } else {
              options._unknown.push(`-m requires a value`);
            }
            break;
          case 's':
            options.stdout = true;
            break;
          case 'o':
            if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
              options.out = args[++i];
            } else {
              options._unknown.push(`-o requires a filepath`);
            }
            break;
          case 'h':
            options.help = true;
            break;
          case 'v':
            options.version = true;
            break;
          default:
            options._unknown.push(`Unknown flag: -${ch}`);
        }
      }
    } else {
      options._unknown.push(`Unexpected positional argument: ${arg}`);
    }
    i++;
  }

  return options;
}

/**
 * Generate help text for the CLI.
 * @returns {string} Formatted help text
 */
export function generateHelp() {
  const version = getVersion();
  return `prpack v${version} — Bundle your branch diff, commits, and modified files into a secret-redacted, paste-ready LLM code review & PR prompt in one command.

Usage: prpack [options]

Options:
  -b, --base <branch>        Compare current branch against a specific base branch/ref
                              (default: auto-detect main/master; fallback to HEAD~1 or working tree diff)
  -S, --staged               Review only staged changes (git diff --cached) instead of full branch diff
  -m, --mode <review|pr|security>
                              Switch prompt mode:
                                review   = Senior engineer code review for bugs, edge cases, logic flaws (default)
                                pr       = Generate GitHub PR title, summary, checklist, and test plan
                                security = Deep audit for auth flaws, injection risks, secret exposure, race conditions
  -s, --stdout               Print generated Markdown bundle directly to stdout
  -o, --out <filepath>       Save generated Markdown bundle to a specific file (e.g., prpack.md)
      --max-lines <number>   Truncate massive diffs/file contents intelligently
                              (keeps first 40% and last 60% with [... truncated N lines ...] marker; default: 600)
      --no-file-context      Include only unified git diff without full modified file contents
      --no-redact            Disable automatic secret redaction (shows warning in output)
      --include <glob/files> Comma-separated list of extra files to explicitly include in full
                              (e.g., --include tsconfig.json,README.md)
  -h, --help                 Show this help message
  -v, --version              Print version number

Examples:
  prpack                              # Default: review mode, auto-detect base, copy to clipboard
  prpack --staged                     # Review only staged changes
  prpack --mode pr --stdout           # Generate PR description, print to stdout
  prpack --mode security -o audit.md  # Security audit, save to file
  prpack --base develop --max-lines 300  # Compare against develop, smaller output
  prpack --include package.json,README.md  # Include extra config files
  prpack --no-redact --stdout         # Debug: show raw output without redaction

Environment:
  PRPACK_NO_COLOR   Set to disable colored output (auto-detected in CI)
`;
}

/**
 * Generate version output.
 * @returns {string} Version string
 */
export function generateVersion() {
  return `prpack v${getVersion()}`;
}