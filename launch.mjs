import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const windows = process.platform === 'win32';
const nodePath = windows
  ? path.join(ROOT, 'runtime', 'node', 'node.exe')
  : path.join(ROOT, 'runtime', 'node', 'bin', 'node');
const tectonicPath = path.join(ROOT, 'runtime', 'tectonic', windows ? 'tectonic.exe' : 'tectonic');
const port = Number(process.env.PORT || 4173);

if (!existsSync(nodePath)) {
  console.error(`The portable Node.js runtime is missing: ${nodePath}`);
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be a number from 1 to 65535.');
  process.exit(1);
}

function dataDirectory() {
  if (process.env.LEAF_DATA_DIR) return path.resolve(process.env.LEAF_DATA_DIR);
  if (windows) return path.join(process.env.LOCALAPPDATA || process.env.APPDATA || homedir(), 'Leaf');
  if (process.platform === 'darwin') return path.join(homedir(), 'Library', 'Application Support', 'Leaf');
  return path.join(process.env.XDG_DATA_HOME || path.join(homedir(), '.local', 'share'), 'leaf');
}

const url = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  HOST: '127.0.0.1',
  PORT: String(port),
  LEAF_DATA_DIR: dataDirectory(),
  TECTONIC_BIN: tectonicPath,
  TECTONIC_CACHE_DIR: path.join(dataDirectory(), 'tectonic-cache'),
};

function openBrowser() {
  if (process.env.LEAF_NO_BROWSER === '1') return;
  const command = windows ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = windows ? ['url.dll,FileProtocolHandler', url] : [url];
  const opener = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  opener.once('error', () => console.log(`Open Leaf in your browser: ${url}`));
  opener.unref?.();
}

function isLeafReady() {
  return new Promise(resolve => {
    const request = http.get(`${url}/api/status`, response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.setTimeout(700, () => request.destroy());
    request.on('error', () => resolve(false));
  });
}

if (await isLeafReady()) {
  console.log(`Leaf is already running at ${url}`);
  openBrowser();
  process.exit(0);
}

const server = spawn(nodePath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env,
  stdio: 'inherit',
  windowsHide: true,
});

let stopped = false;
server.once('error', error => {
  stopped = true;
  console.error(`Could not start Leaf: ${error.message}`);
  process.exitCode = 1;
});
server.once('exit', code => {
  stopped = true;
  if (code && code !== 0) process.exitCode = code;
});
for (let attempt = 0; attempt < 100 && !stopped; attempt++) {
  if (await isLeafReady()) {
    console.log(`Leaf is ready at ${url}`);
    openBrowser();
    break;
  }
  await new Promise(resolve => setTimeout(resolve, 250));
}
if (!stopped && !(await isLeafReady())) {
  console.error(`Leaf did not become ready. You can still open ${url} if the server is starting.`);
}
