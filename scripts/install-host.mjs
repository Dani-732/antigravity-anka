import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const serverPath = path.join(root, 'dist', 'server.mjs');
const sharedDataDir = path.join(os.homedir(), '.anka-2ch');
const target = (process.argv[2] || '').trim().toLowerCase();

function ensureBuilt() {
  if (!fs.existsSync(serverPath)) {
    console.error('dist/server.mjs not found. Please run `npm run build` first.');
    process.exit(1);
  }
}

function copyFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function getClaudeDesktopConfigPath() {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Claude', 'claude_desktop_config.json');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  }
  return path.join(os.homedir(), '.config', 'Claude', 'claude_desktop_config.json');
}

function mergeJsonMcpServer(filePath, serverKey, entry) {
  let obj = {};
  if (fs.existsSync(filePath)) {
    try {
      obj = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      console.warn(`Warning: ${filePath} is not valid JSON; skipping auto-merge.`);
      return false;
    }
  }
  if (!obj.mcpServers || typeof obj.mcpServers !== 'object') obj.mcpServers = {};
  obj.mcpServers[serverKey] = entry;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  return true;
}

function installClaude() {
  ensureBuilt();
  const claudeDir = path.join(os.homedir(), '.claude');
  copyFileSafe(
    path.join(root, 'adapters', 'claude', 'agents', 'chumin.md'),
    path.join(claudeDir, 'agents', 'chumin.md'),
  );
  copyFileSafe(
    path.join(root, 'adapters', 'claude', 'skills', 'anka-2ch-dm', 'SKILL.md'),
    path.join(claudeDir, 'skills', 'anka-2ch-dm', 'SKILL.md'),
  );

  const mcpEntry = {
    command: 'node',
    args: [serverPath, '--host', 'claude', '--web-port', '43210', '--data-dir', sharedDataDir],
  };

  const desktopCfg = getClaudeDesktopConfigPath();
  const mergedDesktop = mergeJsonMcpServer(desktopCfg, 'anka-2ch', mcpEntry);

  console.log('Installed Claude Code / Desktop adapter:');
  console.log(`  Agent : ${path.join(claudeDir, 'agents', 'chumin.md')}`);
  console.log(`  Skill : ${path.join(claudeDir, 'skills', 'anka-2ch-dm', 'SKILL.md')}`);
  if (mergedDesktop) {
    console.log(`  Claude Desktop MCP updated: ${desktopCfg}`);
  }
  console.log('\nIf you use Claude Code CLI, you can also register the MCP server via:');
  console.log(
    `  claude mcp add anka-2ch -- node "${serverPath}" --host claude --web-port 43210 --data-dir "${sharedDataDir}"`,
  );
  console.log('\nWeb UI will be served automatically at http://127.0.0.1:43210 when MCP starts.');
}

function installCodex() {
  ensureBuilt();
  const codexDir = path.join(os.homedir(), '.codex');
  copyFileSafe(
    path.join(root, 'adapters', 'codex', 'skills', 'anka-2ch-dm', 'SKILL.md'),
    path.join(codexDir, 'skills', 'anka-2ch-dm', 'SKILL.md'),
  );

  const tomlPath = path.join(codexDir, 'config.toml');
  const esc = (p) => p.replace(/\\/g, '\\\\');
  const block = [
    '',
    '[mcp_servers.anka_2ch]',
    'command = "node"',
    `args = ["${esc(serverPath)}", "--host", "codex", "--web-port", "43210", "--data-dir", "${esc(sharedDataDir)}"]`,
    '',
  ].join('\n');

  fs.mkdirSync(codexDir, { recursive: true });
  const existing = fs.existsSync(tomlPath) ? fs.readFileSync(tomlPath, 'utf8') : '';
  if (!existing.includes('[mcp_servers.anka_2ch]')) {
    fs.writeFileSync(tomlPath, existing.trimEnd() + '\n' + block, 'utf8');
    console.log(`Added [mcp_servers.anka_2ch] to: ${tomlPath}`);
  } else {
    console.log(`[mcp_servers.anka_2ch] already exists in: ${tomlPath} (kept existing)`);
  }
  console.log(`Installed Codex skill: ${path.join(codexDir, 'skills', 'anka-2ch-dm', 'SKILL.md')}`);
  console.log('Web UI will be served automatically at http://127.0.0.1:43210 when Codex starts.');
}

function installDsh() {
  ensureBuilt();
  const dshDir = path.join(os.homedir(), '.dsh');
  copyFileSafe(
    path.join(root, 'adapters', 'dsh', 'skills', 'anka-2ch-dm', 'SKILL.md'),
    path.join(dshDir, 'skills', 'anka-2ch-dm', 'SKILL.md'),
  );

  const mcpSnippetPath = path.join(dshDir, 'anka-2ch.mcp.json');
  const snippet = {
    mcpServers: {
      'anka-2ch': {
        command: 'node',
        args: [serverPath, '--host', 'dsh', '--web-port', '43210', '--data-dir', sharedDataDir],
      },
    },
  };
  fs.mkdirSync(dshDir, { recursive: true });
  fs.writeFileSync(mcpSnippetPath, JSON.stringify(snippet, null, 2) + '\n', 'utf8');

  console.log('Installed dsh (DeepSeek Harness) adapter:');
  console.log(`  Skill      : ${path.join(dshDir, 'skills', 'anka-2ch-dm', 'SKILL.md')}`);
  console.log(`  MCP Config : ${mcpSnippetPath}`);
  console.log('Add the MCP entry above to your dsh MCP client config (`@deepseek-ai/dsh-mcp-client`).');
  console.log('Web UI will be served automatically at http://127.0.0.1:43210 when MCP starts.');
}

if (target === 'claude') {
  installClaude();
} else if (target === 'codex') {
  installCodex();
} else if (target === 'dsh') {
  installDsh();
} else {
  console.log('Usage: node scripts/install-host.mjs <claude|codex|dsh>');
  process.exit(1);
}
