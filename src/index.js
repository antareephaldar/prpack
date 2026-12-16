/**
 * Main orchestrator for prpack.
 * Coordinates git collection, env detection, redaction, formatting, and output.
 */

import { collectGitContext } from './git.js';
import { collectEnvContext } from './env-detect.js';
import { redactAll } from './redact.js';
import { buildPrompt } from './formatter.js';
import { copyToClipboard } from './clipboard.js';
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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
 * Main entry point for the prpack CLI logic.
 * @param {Object} options - Parsed CLI options
 * @returns {Promise<Object>} Result { success: boolean, output: string, error?: string }
 */
export async function runPrpack(options) {
  try {
    // 1. Collect git context
    const gitContext = await collectGitContext(options);

    // 2. Collect environment context
    const envContext = collectEnvContext();

    // 3. Apply secret redaction
    const { gitContext: redactedGitContext, envContext: redactedEnvContext, totalRedacted, redactedTypes, warning } = redactAll(
      gitContext,
      envContext,
      options.redact !== false
    );

    // 4. Build the Markdown prompt
    const prompt = buildPrompt(redactedGitContext, redactedEnvContext, options, {
      totalRedacted,
      redactedTypes,
      warning
    });

    // 5. Handle output
    const outputs = [];

    // Stdout
    if (options.stdout) {
      console.log(prompt);
      outputs.push('stdout');
    }

    // File output
    if (options.out) {
      try {
        writeFileSync(options.out, prompt, 'utf-8');
        outputs.push(`file: ${options.out}`);
      } catch (err) {
        return { success: false, output: '', error: `Failed to write output file: ${err.message}` };
      }
    }

    // Clipboard (default if no stdout and no file)
    if (!options.stdout && !options.out) {
      const clipboardResult = copyToClipboard(prompt);
      if (clipboardResult.success) {
        outputs.push('clipboard');
      } else {
        outputs.push(`clipboard failed: ${clipboardResult.message}`);
        if (clipboardResult.fallbackPath) {
          outputs.push(`fallback file: ${clipboardResult.fallbackPath}`);
        }
      }
    }

    // Print status to stderr (so it doesn't interfere with stdout)
    const statusMsg = [
      `✅ prpack v${getVersion()} complete`,
      `📋 Output: ${outputs.join(', ')}`,
      totalRedacted > 0 ? `🔒 Redacted ${totalRedacted} potential secret(s)` : null,
      warning ? `⚠️  ${warning}` : null
    ].filter(Boolean).join('\n');

    console.error(statusMsg);

    return { success: true, output: prompt, outputs };
  } catch (err) {
    const errorMsg = `❌ Error: ${err.message}`;
    console.error(errorMsg);
    return { success: false, output: '', error: err.message };
  }
}

// For synchronous version access in CLI
export function getVersionSync() {
  return getVersion();
}