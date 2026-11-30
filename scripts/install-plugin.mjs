import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const pluginTarget = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'anka-2ch');

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.mkdirSync(pluginTarget, { recursive: true });

const itemsToCopy = [
  'plugin.json',
  'mcp_config.json',
  'README.md',
  'assets',
  'skills',
  'agents',
  'rules',
  'dist',
];

for (const item of itemsToCopy) {
  copyRecursive(path.join(root, item), path.join(pluginTarget, item));
}

console.log(`Installed anka-2ch plugin to: ${pluginTarget}`);
