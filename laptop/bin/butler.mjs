#!/usr/bin/env node
// Plain JS so that an old Node gives a clear message instead of a syntax error.
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error(`Butler needs Node 24 or newer (this is ${process.version}). Try: nvm use 24`);
  process.exit(1);
}
await import('../src/cli.ts');
