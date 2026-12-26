import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '..');

// 1. Turso-backed API server (port 4001, proxied under /api)
const api = spawn(process.execPath, [path.join(project, 'server.mjs')], {
  stdio: ['ignore', 'inherit', 'inherit'],
  cwd: project,
});

// 2. Vite dev server (port 3000)
const vite = spawn(process.execPath, [path.join(project, 'node_modules/vite/bin/vite.js'), '--port=3000', '--host=0.0.0.0'], {
  stdio: ['ignore', 'inherit', 'inherit'],
  cwd: project,
});

const kill = () => {
  api.kill();
  vite.kill();
};
process.on('SIGINT', () => {
  kill();
  process.exit(0);
});
process.on('SIGTERM', () => {
  kill();
  process.exit(0);
});
api.on('exit', (code) => {
  if (code && code !== 0) console.error(`[dev] API server exited with ${code}`);
});
vite.on('exit', (code) => {
  api.kill();
  process.exit(code ?? 0);
});
