const { app, BrowserWindow, dialog, Menu, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const isPrimaryInstance = app.requestSingleInstanceLock();
if (!isPrimaryInstance) app.quit();

app.setName('Leaf');
app.setPath('userData', path.join(
  process.env.LOCALAPPDATA || app.getPath('appData'),
  'Leaf',
));
app.setAppUserModelId('com.asifverse4.leaf');

let serverProcess;

function isReady(port) {
  return new Promise(resolve => {
    const request = http.get(`http://127.0.0.1:${port}/api/status`, response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.setTimeout(500, () => request.destroy());
    request.on('error', () => resolve(false));
  });
}

function reservePort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const { port } = listener.address();
      listener.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function canUsePort(port) {
  return new Promise(resolve => {
    const listener = net.createServer();
    listener.once('error', () => resolve(false));
    listener.listen(port, '127.0.0.1', () => {
      listener.close(error => resolve(!error));
    });
  });
}

async function selectPort(dataDirectory) {
  const portFile = path.join(dataDirectory, 'desktop-port');
  let savedPort;
  try {
    const value = Number(await fs.promises.readFile(portFile, 'utf8'));
    if (Number.isInteger(value) && value > 0 && value <= 65535) savedPort = value;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const candidates = [...new Set([savedPort, 4173].filter(Boolean))];
  for (const port of candidates) {
    if (await isReady(port)) return { port, serverAlreadyRunning: true };
    if (await canUsePort(port)) return { port, serverAlreadyRunning: false };
  }
  return { port: await reservePort(), serverAlreadyRunning: false };
}

async function startServer() {
  const root = app.getAppPath();
  const dataDirectory = app.getPath('userData');
  fs.mkdirSync(dataDirectory, { recursive: true });
  const { port, serverAlreadyRunning } = await selectPort(dataDirectory);
  await fs.promises.writeFile(path.join(dataDirectory, 'desktop-port'), String(port), 'utf8');
  if (serverAlreadyRunning) return `http://127.0.0.1:${port}`;

  const nodePath = app.isPackaged
    ? path.join(process.resourcesPath, 'runtime', 'node', 'node.exe')
    : process.execPath;
  const tectonicPath = app.isPackaged
    ? path.join(process.resourcesPath, 'runtime', 'tectonic', 'tectonic.exe')
    : process.env.TECTONIC_BIN || 'tectonic';

  if (!fs.existsSync(nodePath)) throw new Error(`The bundled Node.js runtime is missing: ${nodePath}`);
  if (app.isPackaged && !fs.existsSync(tectonicPath)) throw new Error(`The bundled Tectonic compiler is missing: ${tectonicPath}`);

  serverProcess = spawn(nodePath, [path.join(root, 'server.js')], {
    cwd: root,
    env: {
      ...process.env,
      ...(app.isPackaged ? {} : { ELECTRON_RUN_AS_NODE: '1' }),
      HOST: '127.0.0.1',
      PORT: String(port),
      LEAF_DATA_DIR: dataDirectory,
      TECTONIC_BIN: tectonicPath,
      TECTONIC_CACHE_DIR: path.join(dataDirectory, 'tectonic-cache'),
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  let spawnError;
  serverProcess.once('error', error => { spawnError = error; });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (spawnError) throw new Error(`Could not start Leaf's local server: ${spawnError.message}`);
    if (serverProcess.exitCode !== null) throw new Error(`Leaf's local server exited with code ${serverProcess.exitCode}.`);
    if (await isReady(port)) return `http://127.0.0.1:${port}`;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Leaf did not start its local server within 30 seconds.');
}

async function createWindow() {
  const url = await startServer();
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    show: false,
    backgroundColor: '#f5f7f4',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    try {
      const targetUrl = new URL(target);
      if (targetUrl.protocol === 'http:' || targetUrl.protocol === 'https:') {
        if (targetUrl.origin !== new URL(url).origin) {
          shell.openExternal(targetUrl.toString()).catch(error => console.error(error));
        }
      }
    } catch {}
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, target) => {
    try {
      if (new URL(target).origin !== new URL(url).origin) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });
  await window.loadURL(url);
}

if (isPrimaryInstance) {
  app.whenReady().then(createWindow).catch(error => {
    dialog.showErrorBox('Leaf could not start', error.message);
    app.quit();
  });

  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow().catch(error => {
      dialog.showErrorBox('Leaf could not start', error.message);
      app.quit();
    });
  });

  app.on('before-quit', () => {
    if (serverProcess && serverProcess.exitCode === null) serverProcess.kill();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
