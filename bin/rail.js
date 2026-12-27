#!/usr/bin/env node
import { main } from '../src/cli.js';

// `rail check big.md | head` closes the pipe early. That is not an error.
process.stdout.on('error', (e) => {
  if (e.code !== 'EPIPE') throw e;
});

process.exitCode = await main(process.argv.slice(2));
