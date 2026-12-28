const path = require('node:path');
const { app, BrowserWindow, clipboard, ipcMain, nativeTheme, shell } = require('electron');
const { bindWindowControls, handleWindowControl } = require('./windowControls.cjs');
const { startPrimary } = require('./instance.cjs');
const { createBackend } = require('./backend.cjs');
const { applyAppProxySettings } = require('./backend/networkFetch.cjs');
const { readJson } = require('./backend/utils.cjs');
const {
  registerLocalPdfProtocol,
  registerLocalPdfProtocolScheme,
} = require('./localPdfProtocol.cjs');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
let backend = null;

if (!startPrimary(app, process.platform, () => BrowserWindow.getAllWindows()[0])) return;

registerLocalPdfProtocolScheme();

function getBackend() {
  if (!backend) {
    backend = createBackend({ app });
  }

  return backend;
}

function getAppIconPath() {
  const iconFileName = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const iconRoot = app.isPackaged ? 'dist' : 'public';

  return path.join(__dirname, '..', iconRoot, iconFileName);
}

function shouldIgnoreRendererConsoleMessage(level, message) {
  return (
    level === 'info' &&
    /^Warning: (Bad value, for custom key|TT: undefined function)/.test(message)
  );
}

function isAllowedIpcSender(event) {
  const targetWindow = BrowserWindow.fromWebContents(event?.sender);
  if (!targetWindow || targetWindow.isDestroyed()) {
    return false;
  }
  const senderUrl = String(event?.senderFrame?.url || event?.sender?.getURL?.() || '');
  if (!senderUrl) {
    return false;
  }
  return isDev
    ? Boolean(process.env.VITE_DEV_SERVER_URL) && senderUrl.startsWith(process.env.VITE_DEV_SERVER_URL)
    : senderUrl.startsWith('file://');
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 640,
    minHeight: 480,
    title: 'ReadEx',
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    icon: getAppIconPath(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141413' : '#f3f3f1',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  bindWindowControls(mainWindow);

  const showMainWindow = () => {
    if (mainWindow.isDestroyed() || mainWindow.isVisible()) {
      return;
    }

    mainWindow.show();
    mainWindow.focus();
  };

  mainWindow.once('ready-to-show', showMainWindow);
  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(showMainWindow, 300);
  });

  if (isDev) {
    mainWindow.webContents.on('console-message', (event) => {
      const message = String(event.message ?? '');

      if (shouldIgnoreRendererConsoleMessage(event.level, message)) {
        return;
      }

      const source = event.sourceId ? `${event.sourceId}:${event.lineNumber}` : `line ${event.lineNumber ?? '?'}`;
      console.log(`[renderer:${event.level ?? 'info'}] ${message} (${source})`);
    });

    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      console.error('[renderer] process gone', details);
    });

    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl) => {
      console.error(`[renderer] failed to load ${validatedUrl}: ${errorCode} ${errorDescription}`);
    });
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }

    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowedDevUrl = isDev && url.startsWith(process.env.VITE_DEV_SERVER_URL);
    const allowedFileUrl = !isDev && url.startsWith('file://');

    if (allowedDevUrl || allowedFileUrl) {
      return;
    }

    event.preventDefault();

    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
  });

  if (isDev) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.handle('paperquay:invoke', async (event, command, args) => {
  if (!isAllowedIpcSender(event)) {
    throw new Error('Unauthorized IPC sender');
  }
  return getBackend().invoke(command, args ?? {}, event);
});

ipcMain.on('paperquay:clipboard-read-text', (event) => {
  event.returnValue = isAllowedIpcSender(event) ? clipboard.readText() : '';
});

ipcMain.on('paperquay:clipboard-write-text', (event, value) => {
  if (isAllowedIpcSender(event)) {
    clipboard.writeText(String(value ?? ''));
  }
});

ipcMain.handle('paperquay:window-control', (event, action) => {
  if (!isAllowedIpcSender(event)) {
    return;
  }
  const targetWindow = BrowserWindow.fromWebContents(event.sender);

  if (!targetWindow) {
    return;
  }

  return handleWindowControl(targetWindow, action);
});

app.whenReady().then(async () => {
  const fs = require('node:fs');
  const existingReadItUserData = path.join(app.getPath('appData'), 'ReadIt');
  if (fs.existsSync(path.join(existingReadItUserData, 'PaperQuay'))) {
    app.setPath('userData', existingReadItUserData);
  }
  app.setName('ReadEx');
  if (process.platform === 'win32') {
    app.setAppUserModelId('dev.readex.app');
  }

  getBackend();
  const configPath = path.join(app.getPath('userData'), 'PaperQuay', '.settings', 'paperquay.config.json');
  const readerConfig = readJson(configPath, null);
  const savedProxyUrl = typeof readerConfig?.settings?.httpProxyUrl === 'string'
    ? readerConfig.settings.httpProxyUrl.trim()
    : '';
  if (savedProxyUrl) {
    await applyAppProxySettings(savedProxyUrl).catch(() => {});
  }
  registerLocalPdfProtocol();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  backend?.close();
});
