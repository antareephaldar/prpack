#!/usr/bin/env node
/**
 * prpack - Bundle your branch diff, commits, and modified files into a
 * secret-redacted, paste-ready LLM code review & PR prompt in one command.
 *
 * Entry point for the CLI.
 */

import { parseArgs, generateHelp, generateVersion } from '../src/cli.js';
import { runPrpack, getVersionSync } from '../src/index.js';

// Enable unhandled rejection handling
process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled Rejection:', reason);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err.message);
  process.exit(1);
});

async function main() {
  // Parse command line arguments
  const options = parseArgs(process.argv.slice(2));

  // Handle help flag
  if (options.help) {
    console.log(generateHelp());
    process.exit(0);
  }

  // Handle version flag
  if (options.version) {
    console.log(generateVersion());
    process.exit(0);
  }

  // Handle unknown flags
  if (options._unknown && options._unknown.length > 0) {
    console.error('❌ Errors:');
    for (const err of options._unknown) {
      console.error(`  - ${err}`);
    }
    console.error('');
    console.error('Run `prpack --help` for usage information.');
    process.exit(1);
  }

  // Run the main logic
  const result = await runPrpack(options);

  // Exit with appropriate code
  process.exit(result.success ? 0 : 1);
}

main();