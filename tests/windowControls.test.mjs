import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { bindWindowControls, handleWindowControl } from '../electron/windowControls.cjs';

function fixture(eventFirst = false) {
  const win = new EventEmitter();
  const modes = [];
  let maximized = false, full = false;
  Object.assign(win, {
    isDestroyed: () => false, isFullScreen: () => full, isMaximized: () => maximized,
    maximize() { maximized = true; this.emit('maximize'); },
    unmaximize() { maximized = false; this.emit('unmaximize'); },
    setFullScreen(value) {
      if (!eventFirst) full = value;
      this.emit(value ? 'enter-full-screen' : 'leave-full-screen');
      full = value;
    },
    webContents: Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      send(channel, key, mode) {
        assert.equal(channel, 'paperquay:event');
        assert.equal(key, 'readex:window-mode');
        modes.push(mode);
      },
    }),
  });
  bindWindowControls(win, 'win32');
  return { win, modes };
}

test('native events, double click and exit from full screen reflect the underlying window', () => {
  const { win, modes } = fixture();
  assert.equal(handleWindowControl(win, 'mode'), 'normal');
  win.maximize();
  win.setFullScreen(true);
  assert.equal(handleWindowControl(win, 'mode'), 'fullscreen');
  handleWindowControl(win, 'toggleMaximize');
  handleWindowControl(win, 'toggleMaximize');
  handleWindowControl(win, 'toggleMaximize');
  assert.deepEqual(modes, ['maximized', 'fullscreen', 'maximized', 'normal', 'maximized']);
});

test('Windows can emit full-screen events before isFullScreen reflects the change', async () => {
  const { win, modes } = fixture(true);
  win.setFullScreen(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(modes.at(-1), 'fullscreen');
  handleWindowControl(win, 'toggleMaximize');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(modes.at(-1), 'normal');
  win.maximize();
  win.setFullScreen(true);
  await new Promise(resolve => setImmediate(resolve));
  handleWindowControl(win, 'toggleMaximize');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(modes.at(-1), 'maximized');
});

test('F11 prevents duplicate toggles, passes modified keys through, and handles repeats', () => {
  const { win, modes } = fixture();
  const key = props => {
    let prevented = false;
    win.webContents.emit('before-input-event', { preventDefault() { prevented = true; } },
      { key: 'F11', type: 'keyDown', ...props });
    return prevented;
  };
  assert.equal(key({ control: true }), false);
  assert.equal(key({}), true);
  assert.equal(key({ isAutoRepeat: true }), true);
  assert.equal(key({ type: 'keyUp' }), false);
  assert.equal(key({}), true);
  assert.deepEqual(modes, ['fullscreen', 'normal']);
});
