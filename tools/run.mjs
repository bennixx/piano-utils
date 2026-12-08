// Runs a TypeScript tool script through Vite's module runner (same module resolution as the app).
// Usage: node tools/run.mjs tools/<script>.ts [args…]
import { resolve } from 'node:path';
import { runnerImport } from 'vite';

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('Aufruf: node tools/run.mjs tools/<skript>.ts [argumente]');
  process.exit(1);
}
const { module } = await runnerImport(resolve(script));
await module.main(args);
