/**
 * Environment & project detector.
 * Collects OS info, Node version, shell, and reads project manifest files.
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { platform, arch, release, homedir } from 'node:os';
import { version as nodeVersion } from 'node:process';

/**
 * Detect the current shell.
 * @returns {string} Shell name
 */
function detectShell() {
  // Windows
  if (platform() === 'win32') {
    const comspec = process.env.ComSpec || '';
    if (comspec.toLowerCase().includes('powershell')) return 'PowerShell';
    if (comspec.toLowerCase().includes('cmd')) return 'cmd.exe';
    if (process.env.WT_SESSION) return 'Windows Terminal';
    return 'cmd.exe';
  }

  // Unix-like
  const shell = process.env.SHELL || '';
  if (shell.includes('zsh')) return 'zsh';
  if (shell.includes('bash')) return 'bash';
  if (shell.includes('fish')) return 'fish';
  if (shell.includes('sh')) return 'sh';
  return 'unknown';
}

/**
 * Safely read and parse JSON file.
 * @param {string} filepath - Path to JSON file
 * @returns {Object|null} Parsed JSON or null
 */
function readJsonFile(filepath) {
  try {
    if (existsSync(filepath)) {
      const content = readFileSync(filepath, 'utf-8');
      return JSON.parse(content);
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

/**
 * Safely read text file.
 * @param {string} filepath - Path to text file
 * @returns {string|null} File content or null
 */
function readTextFile(filepath) {
  try {
    if (existsSync(filepath)) {
      return readFileSync(filepath, 'utf-8');
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

/**
 * Parse package.json for relevant fields.
 * @param {Object} pkg - Parsed package.json
 * @returns {Object} Extracted package info
 */
function parsePackageJson(pkg) {
  if (!pkg) return null;
  return {
    name: pkg.name || null,
    version: pkg.version || null,
    description: pkg.description || null,
    scripts: pkg.scripts || {},
    dependencies: pkg.dependencies || {},
    devDependencies: pkg.devDependencies || {},
    peerDependencies: pkg.peerDependencies || {},
    optionalDependencies: pkg.optionalDependencies || {},
    engines: pkg.engines || {},
    packageManager: pkg.packageManager || null,
    workspaces: pkg.workspaces || null
  };
}

/**
 * Parse requirements.txt.
 * @param {string} content - File content
 * @returns {string[]} List of dependencies
 */
function parseRequirementsTxt(content) {
  return content
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .map(line => line.split(/[=<>!~]/)[0].trim());
}

/**
 * Parse pyproject.toml (basic TOML parsing for dependencies).
 * @param {string} content - File content
 * @returns {Object} Parsed project info
 */
function parsePyprojectToml(content) {
  const result = { dependencies: [], devDependencies: [], project: {} };

  try {
    // Simple regex-based parsing for common patterns
    const projectMatch = content.match(/\[project\]([\s\S]*?)(?=\[|\$)/);
    if (projectMatch) {
      const projectContent = projectMatch[1];
      const nameMatch = projectContent.match(/name\s*=\s*["']([^"']+)["']/);
      if (nameMatch) result.project.name = nameMatch[1];

      const versionMatch = projectContent.match(/version\s*=\s*["']([^"']+)["']/);
      if (versionMatch) result.project.version = versionMatch[1];

      const descMatch = projectContent.match(/description\s*=\s*["']([^"']+)["']/);
      if (descMatch) result.project.description = descMatch[1];

      // Dependencies array
      const depsMatch = projectContent.match(/dependencies\s*=\s*\[([\s\S]*?)\]/);
      if (depsMatch) {
        const depsContent = depsMatch[1];
        result.dependencies = depsContent
          .split(',')
          .map(d => d.trim().replace(/["']/g, ''))
          .filter(d => d);
      }
    }

    // Optional dependencies
    const optMatch = content.match(/\[project\.optional-dependencies\]([\s\S]*?)(?=\[|\$)/);
    if (optMatch) {
      const optContent = optMatch[1];
      const devMatch = optContent.match(/dev\s*=\s*\[([\s\S]*?)\]/);
      if (devMatch) {
        const devContent = devMatch[1];
        result.devDependencies = devContent
          .split(',')
          .map(d => d.trim().replace(/["']/g, ''))
          .filter(d => d);
      }
    }
  } catch {
    // Ignore parse errors
  }

  return result;
}

/**
 * Parse Cargo.toml (basic TOML parsing).
 * @param {string} content - File content
 * @returns {Object} Parsed project info
 */
function parseCargoToml(content) {
  const result = { name: null, version: null, dependencies: [], devDependencies: [] };

  try {
    const pkgMatch = content.match(/\[package\]([\s\S]*?)(?=\[|\$)/);
    if (pkgMatch) {
      const pkgContent = pkgMatch[1];
      const nameMatch = pkgContent.match(/name\s*=\s*["']([^"']+)["']/);
      if (nameMatch) result.name = nameMatch[1];

      const versionMatch = pkgContent.match(/version\s*=\s*["']([^"']+)["']/);
      if (versionMatch) result.version = versionMatch[1];
    }

    const depsMatch = content.match(/\[dependencies\]([\s\S]*?)(?=\[|\$)/);
    if (depsMatch) {
      const depsContent = depsMatch[1];
      result.dependencies = depsContent
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#') && line.includes('='))
        .map(line => line.split('=')[0].trim());
    }

    const devDepsMatch = content.match(/\[dev-dependencies\]([\s\S]*?)(?=\[|\$)/);
    if (devDepsMatch) {
      const devDepsContent = devDepsMatch[1];
      result.devDependencies = devDepsContent
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#') && line.includes('='))
        .map(line => line.split('=')[0].trim());
    }
  } catch {
    // Ignore parse errors
  }

  return result;
}

/**
 * Parse go.mod.
 * @param {string} content - File content
 * @returns {Object} Parsed module info
 */
function parseGoMod(content) {
  const result = { module: null, dependencies: [] };

  try {
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('module ')) {
        result.module = trimmed.replace('module ', '').trim();
      } else if (trimmed && !trimmed.startsWith('go ') && !trimmed.startsWith('require ') && !trimmed.startsWith(')')) {
        // Dependency line
        const parts = trimmed.split(' ');
        if (parts.length >= 1) {
          result.dependencies.push(parts[0]);
        }
      }
    }
  } catch {
    // Ignore parse errors
  }

  return result;
}

/**
 * Parse composer.json.
 * @param {Object} pkg - Parsed composer.json
 * @returns {Object} Extracted package info
 */
function parseComposerJson(pkg) {
  if (!pkg) return null;
  return {
    name: pkg.name || null,
    version: pkg.version || null,
    description: pkg.description || null,
    require: pkg.require || {},
    'require-dev': pkg['require-dev'] || {},
    scripts: pkg.scripts || {},
    config: pkg.config || {}
  };
}

/**
 * Collect environment and project information.
 * @returns {Object} Complete environment context
 */
export function collectEnvContext() {
  const cwd = process.cwd();

  // OS & Runtime info
  const env = {
    platform: platform(),
    arch: arch(),
    osRelease: release(),
    nodeVersion: nodeVersion,
    shell: detectShell(),
    cwd: cwd,
    homeDir: homedir(),
    ci: !!process.env.CI,
    githubActions: !!process.env.GITHUB_ACTIONS,
    gitlabCi: !!process.env.GITLAB_CI
  };

  // Project manifests
  const manifests = {};

  // package.json
  const pkgPath = join(cwd, 'package.json');
  const pkg = readJsonFile(pkgPath);
  if (pkg) {
    manifests.packageJson = parsePackageJson(pkg);
  }

  // requirements.txt
  const reqPath = join(cwd, 'requirements.txt');
  const reqContent = readTextFile(reqPath);
  if (reqContent) {
    manifests.requirementsTxt = {
      dependencies: parseRequirementsTxt(reqContent)
    };
  }

  // pyproject.toml
  const pyprojectPath = join(cwd, 'pyproject.toml');
  const pyprojectContent = readTextFile(pyprojectPath);
  if (pyprojectContent) {
    manifests.pyprojectToml = parsePyprojectToml(pyprojectContent);
  }

  // Cargo.toml
  const cargoPath = join(cwd, 'Cargo.toml');
  const cargoContent = readTextFile(cargoPath);
  if (cargoContent) {
    manifests.cargoToml = parseCargoToml(cargoContent);
  }

  // go.mod
  const goModPath = join(cwd, 'go.mod');
  const goModContent = readTextFile(goModPath);
  if (goModContent) {
    manifests.goMod = parseGoMod(goModContent);
  }

  // composer.json
  const composerPath = join(cwd, 'composer.json');
  const composerPkg = readJsonFile(composerPath);
  if (composerPkg) {
    manifests.composerJson = parseComposerJson(composerPkg);
  }

  return { env, manifests };
}