/**
 * Cross-platform zero-dependency clipboard utility.
 * Windows: PowerShell Set-Clipboard (with clip fallback)
 * macOS: pbcopy
 * Linux: wl-copy, xclip, xsel (in order)
 */

import { spawnSync } from 'node:child_process';
import { platform } from 'node:os';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Copy text to clipboard on Windows using PowerShell.
 * @param {string} text - Text to copy
 * @returns {Object} { success: boolean, message: string }
 */
function copyWindows(text) {
  // Try PowerShell Set-Clipboard first (proper UTF-8 support)
  try {
    const psScript = `
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$text = @'
${text.replace(/'/g, "''")}
'@
Set-Clipboard -Value $text
`;
    const result = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 5000
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard via PowerShell' };
    }
  } catch {
    // Fall through to clip.exe
  }

  // Fallback to clip.exe (may have encoding issues with Unicode)
  try {
    const result = spawnSync('cmd', ['/c', 'clip'], {
      input: text,
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 3000
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard via clip.exe (note: Unicode may not render correctly)' };
    }
  } catch {
    // Fall through
  }

  return { success: false, message: 'Failed to copy: neither PowerShell nor clip.exe available' };
}

/**
 * Copy text to clipboard on macOS using pbcopy.
 * @param {string} text - Text to copy
 * @returns {Object} { success: boolean, message: string }
 */
function copyMacOS(text) {
  try {
    const result = spawnSync('pbcopy', [], {
      input: text,
      encoding: 'utf-8',
      timeout: 3000
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard via pbcopy' };
    }
  } catch {
    // Fall through
  }

  return { success: false, message: 'Failed to copy: pbcopy not available' };
}

/**
 * Copy text to clipboard on Linux.
 * Tries wl-copy (Wayland), xclip, xsel in order.
 * @param {string} text - Text to copy
 * @returns {Object} { success: boolean, message: string }
 */
function copyLinux(text) {
  // Try wl-copy (Wayland)
  try {
    const result = spawnSync('wl-copy', [], {
      input: text,
      encoding: 'utf-8',
      timeout: 3000
    });
    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard via wl-copy (Wayland)' };
    }
  } catch {
    // Fall through
  }

  // Try xclip -selection clipboard
  try {
    const result = spawnSync('xclip', ['-selection', 'clipboard'], {
      input: text,
      encoding: 'utf-8',
      timeout: 3000
    });
    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard via xclip' };
    }
  } catch {
    // Fall through
  }

  // Try xsel --clipboard --input
  try {
    const result = spawnSync('xsel', ['--clipboard', '--input'], {
      input: text,
      encoding: 'utf-8',
      timeout: 3000
    });
    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard via xsel' };
    }
  } catch {
    // Fall through
  }

  return { success: false, message: 'No clipboard utility found. Install wl-copy (Wayland), xclip, or xsel.' };
}

/**
 * Write output to a fallback file.
 * @param {string} text - Text to write
 * @param {string} cwd - Working directory
 * @returns {string} File path written
 */
function writeFallbackFile(text, cwd) {
  const filepath = join(cwd, 'prpack-output.md');
  try {
    writeFileSync(filepath, text, 'utf-8');
    return filepath;
  } catch {
    return null;
  }
}

/**
 * Copy text to system clipboard (cross-platform).
 * @param {string} text - Text to copy
 * @returns {Object} { success: boolean, message: string, fallbackPath?: string }
 */
export function copyToClipboard(text) {
  const currentPlatform = platform();
  let result;

  switch (currentPlatform) {
    case 'win32':
      result = copyWindows(text);
      break;
    case 'darwin':
      result = copyMacOS(text);
      break;
    case 'linux':
    case 'freebsd':
    case 'openbsd':
    case 'sunos':
      result = copyLinux(text);
      break;
    default:
      result = { success: false, message: `Unsupported platform: ${currentPlatform}` };
  }

  // If clipboard failed, write to fallback file
  if (!result.success) {
    const fallbackPath = writeFallbackFile(text, process.cwd());
    if (fallbackPath) {
      result.fallbackPath = fallbackPath;
      result.message += ` — Output written to ${fallbackPath}`;
    }
  }

  return result;
}