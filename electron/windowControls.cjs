function windowMode(target) {
  if (target.isFullScreen()) return 'fullscreen';
  return target.isMaximized() ? 'maximized' : 'normal';
}

function bindWindowControls(mainWindow, platform = process.platform) {
  let lastMode;
  const notifyMode = (next) => {
    if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
    const mode = next ?? windowMode(mainWindow);
    if (mode === lastMode) return;
    lastMode = mode;
    mainWindow.webContents.send('paperquay:event', 'readex:window-mode', mode);
  };
  for (const event of ['maximize', 'unmaximize', 'restore']) {
    mainWindow.on(event, () => notifyMode());
  }
  // On Windows the native transition event can precede the change to
  // isFullScreen(). Use the event, then reconcile the restored bounds.
  mainWindow.on('enter-full-screen', () => notifyMode('fullscreen'));
  mainWindow.on('leave-full-screen', () => {
    notifyMode(mainWindow.isMaximized() ? 'maximized' : 'normal');
    setImmediate(() => notifyMode());
  });
  if (platform !== 'darwin') {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F11' && !input.control && !input.meta && !input.alt && !input.shift) {
        event.preventDefault();
        if (!input.isAutoRepeat) mainWindow.setFullScreen(!mainWindow.isFullScreen());
      }
    });
  }
}

function handleWindowControl(targetWindow, action) {
  if (action === 'mode') return windowMode(targetWindow);

  if (action === 'minimize') {
    targetWindow.minimize();
    return;
  }

  if (action === 'toggleMaximize') {
    if (targetWindow.isFullScreen()) {
      targetWindow.setFullScreen(false);
    } else if (targetWindow.isMaximized()) {
      targetWindow.unmaximize();
    } else {
      targetWindow.maximize();
    }
    return;
  }

  if (action === 'close') {
    targetWindow.close();
  }
}

module.exports = { bindWindowControls, handleWindowControl };
