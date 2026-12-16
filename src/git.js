/**
 * Git context collector using node:child_process.
 * Safely handles missing git, non-git directories, fresh repos with zero commits.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { platform } from 'node:os';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Check if git is available in PATH.
 * @returns {boolean}
 */
function isGitAvailable() {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Execute a git command safely, returning stdout or null on failure.
 * @param {string[]} args - Git command arguments
 * @param {Object} opts - Options for spawnSync
 * @returns {string|null} Command output or null
 */
function gitCommand(args, opts = {}) {
  if (!isGitAvailable()) {
    return null;
  }

  const defaultOpts = {
    encoding: 'utf-8',
    cwd: process.cwd(),
    maxBuffer: 1024 * 1024 * 10, // 10MB
    windowsHide: true,
    ...opts
  };

  try {
    const result = spawnSync('git', args, defaultOpts);
    if (result.status === 0) {
      return result.stdout?.toString().trim() || '';
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Check if current directory is a git repository.
 * @returns {boolean}
 */
export function isGitRepo() {
  return gitCommand(['rev-parse', '--git-dir']) !== null;
}

/**
 * Get current branch name.
 * @returns {string|null} Branch name or null
 */
export function getCurrentBranch() {
  return gitCommand(['branch', '--show-current']);
}

/**
 * Get the default/base branch (main or master).
 * @returns {string|null} Base branch name or null
 */
export function getBaseBranch() {
  // Try to get the default branch from origin/HEAD
  const defaultBranch = gitCommand(['symbolic-ref', 'refs/remotes/origin/HEAD', '--short']);
  if (defaultBranch) {
    return defaultBranch.replace('origin/', '');
  }

  // Fallback: check if main or master exists locally
  const branches = gitCommand(['branch', '--list', 'main', 'master']);
  if (branches) {
    if (branches.includes('main')) return 'main';
    if (branches.includes('master')) return 'master';
  }

  // Fallback: check remote branches
  const remoteBranches = gitCommand(['branch', '-r', '--list', 'origin/main', 'origin/master']);
  if (remoteBranches) {
    if (remoteBranches.includes('origin/main')) return 'main';
    if (remoteBranches.includes('origin/master')) return 'master';
  }

  return null;
}

/**
 * Check if the repo has any commits.
 * @returns {boolean}
 */
export function hasCommits() {
  return gitCommand(['rev-parse', '--verify', 'HEAD']) !== null;
}

/**
 * Get commit history since base branch.
 * @param {string} base - Base branch/ref
 * @returns {string[]} Array of commit lines
 */
export function getCommitHistory(base) {
  const output = gitCommand(['log', `${base}..HEAD`, '--oneline']);
  if (!output) return [];
  return output.split('\n').filter(line => line.trim());
}

/**
 * Get git status --short.
 * @returns {Object} Parsed status { modified, staged, untracked }
 */
export function getStatus() {
  const output = gitCommand(['status', '--short']);
  if (!output) return { modified: [], staged: [], untracked: [] };

  const modified = [];
  const staged = [];
  const untracked = [];

  for (const line of output.split('\n')) {
    if (!line.trim()) continue;
    const status = line.slice(0, 2);
    const file = line.slice(3).trim();
    if (status[0] !== ' ' && status[0] !== '?') {
      staged.push(file);
    }
    if (status[1] !== ' ') {
      modified.push(file);
    }
    if (status === '??') {
      untracked.push(file);
    }
  }

  return { modified, staged, untracked };
}

/**
 * Get diff stats (git diff --stat).
 * @param {string} base - Base branch/ref
 * @param {boolean} staged - Whether to use --cached
 * @returns {string|null} Diff stat output
 */
export function getDiffStat(base, staged = false) {
  const args = ['diff', '--stat'];
  if (staged) {
    args.push('--cached');
  } else if (base) {
    args.push(`${base}...HEAD`);
  }
  return gitCommand(args);
}

/**
 * Get unified diff.
 * @param {string} base - Base branch/ref
 * @param {boolean} staged - Whether to use --cached
 * @param {string[]} includeFiles - Extra files to include
 * @returns {string|null} Unified diff output
 */
export function getUnifiedDiff(base, staged = false, includeFiles = []) {
  const lockfilePatterns = [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'Cargo.lock',
    'poetry.lock',
    'uv.lock',
    'go.sum'
  ];

  const args = ['diff'];
  if (staged) {
    args.push('--cached');
  } else if (base) {
    args.push(`${base}...HEAD`);
  }

  // Add extra files to include
  for (const file of includeFiles) {
    args.push(file);
  }

  let output = gitCommand(args);
  if (!output) return null;

  // Filter out lockfiles and binary files: group lines into per-file blocks
  // (a block starts at each `diff --git ...` header) and drop lockfile/binary blocks whole.
  const binaryExts = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.woff', '.woff2', '.ttf', '.eot', '.otf', '.mp4', '.webm', '.mov', '.avi', '.mp3', '.wav', '.ogg', '.zip', '.tar', '.gz', '.rar', '.7z', '.pdf', '.exe', '.dll', '.so', '.dylib', '.class', '.jar', '.node'];
  const blocks = [];
  let current = null;
  for (const line of output.split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = { header: line, lines: [line], binary: false };
      blocks.push(current);
    } else if (current) {
      current.lines.push(line);
      if (line.includes('Binary files') && line.includes('differ')) current.binary = true;
    } else {
      blocks.push({ header: '', lines: [line], binary: false });
    }
  }
  const finalLines = [];
  for (const block of blocks) {
    const file = block.header.split(' ').pop() || '';
    const lower = file.toLowerCase();
    const isLock = lockfilePatterns.some(lf => lower.endsWith(lf));
    const isBinaryExt = binaryExts.some(ext => lower.endsWith(ext));
    if (block.header && (isLock || isBinaryExt || block.binary)) continue;
    finalLines.push(...block.lines);
  }

  const result = finalLines.join('\n').trim();
  return result || null;
}

/**
 * Get full contents of modified source files.
 * @param {string[]} files - List of file paths
 * @param {number} maxLines - Maximum lines per file (0 = no limit)
 * @returns {Object} Map of file path to content
 */
export function getFileContents(files, maxLines = 400) {
  const contents = {};
  const binaryExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.svg', '.webp',
    '.woff', '.woff2', '.ttf', '.eot', '.otf',
    '.mp4', '.webm', '.mov', '.avi',
    '.mp3', '.wav', '.ogg',
    '.zip', '.tar', '.gz', '.rar', '.7z',
    '.pdf', '.doc', '.docx',
    '.exe', '.dll', '.so', '.dylib',
    '.class', '.jar', '.war',
    '.pyc', '.pyo',
    '.node',
    '.lock'];

  for (const file of files) {
    // Skip lockfiles
    const lowerFile = file.toLowerCase();
    if (['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'cargo.lock', 'poetry.lock', 'uv.lock', 'go.sum']
      .some(lf => lowerFile.endsWith(lf))) {
      continue;
    }

    // Skip binary extensions
    if (binaryExtensions.some(ext => lowerFile.endsWith(ext))) {
      continue;
    }

    // Skip deleted / missing files (works for untracked files too, on all platforms)
    const absPath = join(process.cwd(), file);
    if (!existsSync(absPath)) continue;
    try {
      if (!statSync(absPath).isFile()) continue;
      if (statSync(absPath).size > 1024 * 1024 * 2) continue;
    } catch { continue; }

    // Get file content via fs (cross-platform; `cat` does not exist on Windows)
    try {
      const content = readFileSync(absPath, 'utf-8');
      if (content.includes('\0')) continue; // binary sniff

      const lines = content.split('\n');
      if (maxLines > 0 && lines.length > maxLines) {
        // Truncate intelligently: first 40% + last 60%
        const firstPart = Math.floor(maxLines * 0.4);
        const lastPart = maxLines - firstPart;
        const truncated = lines.length - maxLines;
        const kept = lines.slice(0, firstPart).join('\n') +
          `\n\n[... truncated ${truncated} lines ...]\n\n` +
          lines.slice(-lastPart).join('\n');
        contents[file] = kept;
      } else {
        contents[file] = content;
      }
    } catch {
      // Skip files that can't be read
    }
  }

  return contents;
}

/**
 * Get all modified files from diff.
 * @param {string} base - Base branch/ref
 * @param {boolean} staged - Whether to use --cached
 * @returns {string[]} List of modified file paths
 */
export function getModifiedFiles(base, staged = false) {
  const args = ['diff', '--name-only'];
  if (staged) {
    args.push('--cached');
  } else if (base) {
    args.push(`${base}...HEAD`);
  }

  const output = gitCommand(args);
  if (!output) return [];
  return output.split('\n').filter(f => f.trim());
}

/**
 * Collect all git context for the current repository.
 * @param {Object} options - CLI options
 * @returns {Object} Complete git context
 */
export async function collectGitContext(options) {
  if (!isGitAvailable()) {
    throw new Error('Git is not installed or not in PATH');
  }

  if (!isGitRepo()) {
    throw new Error('Current directory is not a git repository');
  }

  let currentBranch = getCurrentBranch();
  if (!currentBranch) {
    const short = gitCommand(['rev-parse', '--short', 'HEAD']);
    currentBranch = short ? `detached@${short}` : 'HEAD';
  }

  let baseBranch = options.base;
  if (!baseBranch) {
    baseBranch = getBaseBranch();
  }

  // If still no base branch, or we're on the base branch with commits
  if (!baseBranch || (baseBranch === currentBranch && hasCommits())) {
    // Check if there are commits
    if (hasCommits()) {
      baseBranch = 'HEAD~1';
    } else {
      // No commits at all - use working tree diff
      baseBranch = null;
    }
  }

  const staged = options.staged;

  // Get status
  const status = getStatus();

  // Get modified files
  let modifiedFiles = [];
  let diffStat = null;
  let unifiedDiff = null;
  let commitHistory = [];
  let fileContents = {};

  if (baseBranch) {
    modifiedFiles = getModifiedFiles(baseBranch, staged);
    diffStat = getDiffStat(baseBranch, staged);
    unifiedDiff = getUnifiedDiff(baseBranch, staged, []);
    commitHistory = getCommitHistory(baseBranch);
    if (!staged) {
      // Append uncommitted working-tree changes (spec: base...HEAD plus working tree)
      const wtDiff = getUnifiedDiff(null, false, []);
      const wtFiles = getModifiedFiles(null, false);
      for (const f of wtFiles) if (!modifiedFiles.includes(f)) modifiedFiles.push(f);
      if (wtDiff) unifiedDiff = unifiedDiff ? `${unifiedDiff}\n\n# --- Uncommitted working tree changes ---\n${wtDiff}` : wtDiff;
    }
  } else {
    // No base branch (fresh repo) - use working tree
    modifiedFiles = [...status.modified, ...status.staged, ...status.untracked].filter((v, i, a) => a.indexOf(v) === i);
    diffStat = getDiffStat('', staged);
    unifiedDiff = getUnifiedDiff('', staged, []);
    commitHistory = [];
  }

  // Explicit --include files: add to diff scope & file list
  if (options.include && options.include.length) {
    for (const f of options.include) {
      if (!modifiedFiles.includes(f)) modifiedFiles.push(f);
    }
    // Untracked included files won't appear in git diff; fileContents below carries them.
    // Tracked included files: append their working-tree/staged diff when present.
    const incDiff = (() => {
      try {
        const out = gitCommand(['diff', 'HEAD', '--', ...options.include]);
        return out && out.trim() ? out : null;
      } catch { return null; }
    })();
    if (incDiff) unifiedDiff = unifiedDiff ? `${unifiedDiff}\n\n${incDiff}` : incDiff;
  }

  // Get file contents if enabled
  if (options.fileContext !== false) {
    fileContents = getFileContents(modifiedFiles, 400);
  }

  return {
    currentBranch,
    baseBranch,
    staged,
    status,
    modifiedFiles,
    diffStat,
    unifiedDiff,
    commitHistory,
    fileContents
  };
}