// Only the installed Windows app shares the live library and updater.
function startPrimary(app, platform, getWindow) {
  if (platform !== 'win32' || !app.isPackaged) return true;
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return false;
  }
  app.on('second-instance', () => {
    const win = getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });
  return true;
}

module.exports = { startPrimary };
