import { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, Tray } from 'electron';
import path from 'path';
import fs from 'fs';
import { ChildProcess, spawn } from 'child_process';

let setupWindow: BrowserWindow | null = null;
let petWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let backendProcess: ChildProcess | null = null;

const isDev = !app.isPackaged;
const BACKEND_PORT = 8765;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;

if (process.platform === 'win32') {
  app.disableHardwareAcceleration();
}

function configPath() {
  return path.join(app.getPath('userData'), 'pet-config.json');
}

function loadConfig(): { width?: number; height?: number; lastPetId?: string } {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf-8'));
  } catch {
    return {};
  }
}

function saveConfig(update: Record<string, unknown>) {
  const existing = loadConfig();
  fs.writeFileSync(configPath(), JSON.stringify({ ...existing, ...update }, null, 2));
}

async function waitForBackend(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BACKEND_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // Keep polling.
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
}

async function startBackend() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/health`);
    if (res.ok) return;
  } catch {
    // Need to start it.
  }

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const serverPath = path.join(__dirname, '..', 'backend-ts', 'server.ts');
  backendProcess = spawn(npxCmd, ['tsx', serverPath], {
    cwd: path.join(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(BACKEND_PORT), HOST: '127.0.0.1' },
  });

  backendProcess.stdout?.on('data', (chunk: Buffer) => {
    console.log(`[Backend] ${chunk.toString().trim()}`);
  });
  backendProcess.stderr?.on('data', (chunk: Buffer) => {
    console.error(`[Backend] ${chunk.toString().trim()}`);
  });
  backendProcess.on('exit', (code) => {
    console.log(`[Backend] exited with code ${code}`);
    backendProcess = null;
  });

  await waitForBackend();
}

function loadSetupUrl(hash = '/') {
  if (!setupWindow) return;
  if (isDev) {
    setupWindow.loadURL(`http://localhost:5173/#${hash}`);
  } else {
    setupWindow.loadFile(path.join(__dirname, '..', 'dist-react', 'index.html'), { hash });
  }
}

function createSetupWindow(hash = '/') {
  if (setupWindow) {
    setupWindow.show();
    loadSetupUrl(hash);
    return;
  }

  setupWindow = new BrowserWindow({
    width: 600,
    height: 700,
    resizable: false,
    title: 'Desktop Pet',
    titleBarStyle: 'hiddenInset',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  loadSetupUrl(hash);
  setupWindow.once('ready-to-show', () => setupWindow?.show());
  setupWindow.on('closed', () => {
    setupWindow = null;
  });
}

function petUrl(petId: string) {
  if (isDev) return `http://localhost:5173/#/pet/${petId}`;
  return '';
}

function loadPetWindow(petId: string) {
  if (!petWindow) return;
  if (isDev) {
    petWindow.loadURL(petUrl(petId));
  } else {
    petWindow.loadFile(path.join(__dirname, '..', 'dist-react', 'index.html'), {
      hash: `/pet/${petId}`,
    });
  }
}

function zoomPet(delta: number) {
  if (!petWindow) return;
  const [width] = petWindow.getSize();
  const next = Math.max(150, Math.min(800, width + delta));
  petWindow.setSize(next, next);
  saveConfig({ width: next, height: next });
}

function reuploadCurrentPet() {
  const petId = loadConfig().lastPetId;
  if (petWindow) {
    petWindow.close();
    petWindow = null;
  }
  createSetupWindow(petId ? `/pet/${petId}/setup` : '/');
}

function createPetWindow(petId: string) {
  saveConfig({ lastPetId: petId });
  const display = screen.getPrimaryDisplay().workAreaSize;
  const saved = loadConfig();
  const size = Math.max(150, Math.min(800, saved.width || 300));

  petWindow = new BrowserWindow({
    width: size,
    height: size,
    x: display.width - size - 48,
    y: display.height - size - 48,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  petWindow.setVisibleOnAllWorkspaces(true);
  petWindow.once('ready-to-show', () => petWindow?.show());

  petWindow.webContents.on('context-menu', (event) => {
    event.preventDefault();
    Menu.buildFromTemplate([
      { label: '放大', click: () => zoomPet(40) },
      { label: '缩小', click: () => zoomPet(-40) },
      { type: 'separator' },
      { label: '重新上传照片', click: reuploadCurrentPet },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]).popup();
  });

  petWindow.webContents.on('input-event', (_event, input) => {
    if ((input as any).type !== 'mouseWheel') return;
    const deltaY = (input as any).deltaY || 0;
    if (deltaY !== 0) zoomPet(deltaY < 0 ? 20 : -20);
  });

  petWindow.on('closed', () => {
    petWindow = null;
  });

  loadPetWindow(petId);
}

function createTray() {
  const icon = nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAA6ElEQVQ4y62TzQ3CMBCE3yYF0AEdQAdQAnRACSkhJVACHcSXnIgUKIES6IASOAAXy4mN+JGQRlrZ3pn5vLsBfqkwxjAzB+ccACAi4pyLmDn4OgEAaq0PzByJSPTgR0QCAJCZEwB7rfVRKWVzAkBEIqVUCGAvImER8bXWp0dyU4JIKRUy814pdSIi+8qygYhkNnkAgJnj7JYNAM7MHGutT9kzM8iffs8kvu9vAIRE5Ja/8X3/KCIxAPSBWwDOuaB5v1NKJV8BXsHNYiKCiPQAQEQSEQlzzypAcR+1UkowcwgAfSK6/AN/AIKMcT1MT/ETAAAAAElFTkSuQmCC',
  );
  tray = new Tray(icon);
  tray.setToolTip('Desktop Pet');
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: '显示/隐藏宠物',
      click: () => {
        if (petWindow) {
          if (petWindow.isVisible()) petWindow.hide();
          else petWindow.show();
          return;
        }
        const petId = loadConfig().lastPetId;
        if (petId) createPetWindow(petId);
        else createSetupWindow('/');
      },
    },
    { label: '重新上传照片', click: reuploadCurrentPet },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() },
  ]));
}

ipcMain.on('resize-pet-window', (_event, width: number, height: number) => {
  if (!petWindow) return;
  const nextWidth = Math.max(150, Math.min(800, Math.round(width)));
  const nextHeight = Math.max(150, Math.min(800, Math.round(height)));
  petWindow.setSize(nextWidth, nextHeight);
  saveConfig({ width: nextWidth, height: nextHeight });
});

ipcMain.on('zoom-pet', (_event, delta: number) => zoomPet(delta));

ipcMain.on('show-pet-window', (_event, petId?: string) => {
  const resolved = petId || loadConfig().lastPetId;
  if (!resolved) {
    createSetupWindow('/');
    return;
  }
  if (!petWindow) createPetWindow(resolved);
  else {
    saveConfig({ lastPetId: resolved });
    loadPetWindow(resolved);
    petWindow.show();
  }
});

ipcMain.on('close-setup-window', () => setupWindow?.close());

ipcMain.handle('get-backend-url', () => BACKEND_URL);
ipcMain.handle('get-last-pet-id', () => loadConfig().lastPetId || null);

app.whenReady().then(async () => {
  await startBackend();
  createTray();
  const lastPetId = loadConfig().lastPetId;
  createSetupWindow(lastPetId ? '/' : '/');
});

app.on('window-all-closed', () => {
  // Keep app alive in tray.
});

app.on('before-quit', () => {
  if (backendProcess) {
    backendProcess.kill();
    backendProcess = null;
  }
});
