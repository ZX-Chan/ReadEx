// Called with two PDF tabs open and the second paper visible. Exercise the
// actual rail, PDF containers and window events rather than just CSS widths.
const assert = require('node:assert/strict');

module.exports = async function exerciseDividers(contents) {
  const run = (fn, ...args) => contents.executeJavaScript('(' + fn + ')(...' + JSON.stringify(args) + ')', true);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(test, label) {
    const deadline = Date.now() + 5000;
    while (!await test()) {
      if (Date.now() > deadline) throw Error('Divider test timed out at ' + label);
      await wait(50);
    }
  }
  const assistant = '[aria-label="调整问答侧栏宽度"]';
  const split = '[aria-label="调整分屏比例"]';
  const read = selector => run(s => {
    const handle = document.querySelector(s);
    if (!handle?.offsetWidth) return null;
    const rect = handle.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    const panel = document.querySelector('[data-pq-assistant-panel="true"]');
    return {
      x, y, edge: panel.getBoundingClientRect().left, width: panel.getBoundingClientRect().width,
      hit: handle.contains(document.elementFromPoint(x, y)),
      blocked: getComputedStyle(handle.parentElement).pointerEvents === 'none',
      dragging: document.documentElement.hasAttribute('data-resizing-columns'),
      cursor: getComputedStyle(document.elementFromPoint(x, y)).cursor,
      expected: getComputedStyle(handle).cursor,
    };
  }, selector);
  const mouse = async (type, pos, delta = 0, button = 'left') => {
    contents.sendInputEvent({ type, x: pos.x + delta, y: pos.y, ...(type === 'mouseMove'
      ? delta ? { modifiers: [button + 'ButtonDown'] } : {}
      : { button, clickCount: 1 }) });
    await wait(100);
  };
  const drag = async (selector, delta, { button = 'left', end, clamp = false } = {}) => {
    const start = await read(selector);
    assert.ok(start?.hit, 'Divider hit area at the visible edge of ' + selector);
    await mouse('mouseMove', start);
    await mouse('mouseDown', start, 0, button);
    if (button === 'left' && !clamp) {
      await run(x => {
        for (const type of ['pointermove', 'pointerup']) {
          window.dispatchEvent(new PointerEvent(type, { pointerId: 999, clientX: x }));
        }
      }, start.x - 60);
      await wait(60);
      const otherPointer = await read(selector);
      assert.equal(otherPointer.x, start.x, 'Another pointer must not move the divider');
      assert.ok(otherPointer.dragging, 'Another pointer must not end the drag');
    }
    await mouse('mouseMove', start, delta, button);
    if (button === 'left') await until(async () => (await read(selector)).x !== start.x,
      selector + ' move ' + delta + ' from ' + start.x);
    const moved = await read(selector);
    if (end) {
      await run(type => window.dispatchEvent(type === 'blur' ? new Event('blur') : new PointerEvent(type, { pointerId: 1 })), end);
      await wait(90);
      await mouse('mouseMove', start, delta + 25, button);
    }
    const stopped = await read(selector);
    await mouse('mouseUp', start, delta, button);
    await wait(260);
    const last = await read(selector);
    if (!clamp) {
      const expected = start.x + (button === 'left' ? delta : 0);
      assert.ok(Math.abs(moved.x - expected) <= 1, selector + ' expected ' + expected + ' got ' + moved.x);
    }
    if (button === 'left') {
      assert.ok(moved.dragging);
      assert.equal(moved.cursor, moved.expected, 'Cursor must remain visible over PDF content');
    } else {
      assert.equal(moved.dragging, false, 'Secondary buttons must not resize');
    }
    if (end) {
      assert.equal(stopped.blocked || stopped.dragging, false, 'Release PDF interaction on ' + end);
      assert.equal(stopped.x, moved.x, 'Do not keep dragging after ' + end);
    }
    assert.ok(Math.abs(last.x - moved.x) <= 1, 'Panel must not bounce on release');
    assert.ok(!last.dragging && !last.blocked);
    if (selector === assistant) {
      assert.ok(Math.abs(last.x - last.edge) <= 1);
      assert.equal(await run(() => Number(localStorage.getItem('paper-reader-assistant-panel-width-v1'))), Math.round(last.width));
    }
    return last;
  };

  await until(() => read(assistant), 'assistant visible');
  await wait(350);
  const original = await read(assistant);
  await drag(assistant, -12);
  await drag(assistant, 12);
  await drag(assistant, -10, { button: 'right' });
  const limit = await drag(assistant, 45 - original.x, { clamp: true });
  await drag(assistant, original.x - limit.x);

  await run(() => {
    const tab = [...document.querySelectorAll('[data-active-tab="true"]')].find(n => n.offsetWidth);
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 235, clientY: 23 }));
  });
  await until(() => run(() => {
    const button = [...document.querySelectorAll('button,[role="menuitem"]')].find(n => n.offsetWidth && n.innerText.includes('分屏对照'));
    button?.click();
    return !!button;
  }), 'split menu');
  await until(() => read(split), 'split visible');
  await wait(350);
  await drag(split, 24, { end: 'blur' });
  await drag(split, -24, { end: 'pointercancel' });
  await drag(split, -24, { button: 'right' });
  await run(() => document.querySelector('[title="关闭分屏对照"]').click());
  await until(async () => !(await read(split)), 'exit split');
};
