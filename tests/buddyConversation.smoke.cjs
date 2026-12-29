// Keep the stream under explicit test control so scrolling, stopping and
// switching chats are checked while a real IPC request is outstanding.
const assert = require('node:assert/strict');

module.exports = function conversationTest() {
  const requests = [];
  let pending;

  function reply(event, args) {
    assert.equal(pending, undefined);
    requests.push(args.options);
    pending = (kind, extra = {}) => {
      event.sender.send('paperquay:event', 'paperquay://qa-stream', { kind, requestId: args.requestId, ...extra });
      if (kind !== 'delta') pending = undefined;
    };
  }

  async function exercise(contents) {
    const run = (fn, ...args) => contents.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', true);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const until = async (read, label) => {
      for (let i = 0; i < 120; i++) {
        const value = await read();
        if (value) return value;
        await wait(55);
      }
      throw Error('Buddy timeout at ' + label + ' ' + await run(() => document.body.innerText.slice(-480)));
    };
    const exists = selector => run(s => Boolean(document.querySelector(s)), selector);
    const click = async selector => {
      await until(() => exists(selector), selector);
      await run(s => document.querySelector(s).click(), selector);
      await wait(75);
    };
    const input = '.pq-assistant-composer textarea';
    const history = '.pq-reader-sidebar-chat-toolbar [aria-label="历史记录"]';
    const newChat = '.pq-reader-sidebar-chat-toolbar [aria-label="新对话"]';
    const scroll = '.pq-reader-sidebar-chat-scroll';
    const body = () => run(s => document.querySelector(s).innerText, scroll);
    const fill = async (value, selector = input) => {
      await run((s, value) => {
        const el = document.querySelector(s);
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, selector, value);
      await wait(120);
    };
    const value = (selector = input) => run(s => document.querySelector(s)?.value, selector);
    const chats = () => run(() => [...document.querySelectorAll('[data-chat-session]')].map(el => el.dataset.chatSession));
    const start = async selector => {
      await click(selector);
      await until(() => pending, 'mock request');
    };
    const finish = async text => {
      pending('delta', { text });
      pending('done');
      await until(async () => (await body()).includes(text) && await exists('.pq-ask-submit'), 'reply ' + text);
    };
    const crop = async () => {
      const { x, y } = await run(() => {
        const rect = document.querySelector('.page[data-page-number="1"] .canvasWrapper canvas').getBoundingClientRect();
        return { x: Math.round(rect.left + rect.width * .3), y: Math.round(rect.top + 155) };
      });
      contents.sendInputEvent({ type: 'mouseMove', x, y });
      contents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1, modifiers: ['alt'] });
      await wait(60);
      contents.sendInputEvent({ type: 'mouseMove', x: x + 110, y: y + 66, modifiers: ['alt', 'leftButtonDown'] });
      contents.sendInputEvent({ type: 'mouseUp', x: x + 110, y: y + 66, button: 'left', clickCount: 1, modifiers: ['alt'] });
      await until(() => exists('.pq-reader-sidebar-chat-area [aria-label="移除"]'), 'real PDF crop');
    };
    const selectLayout = async layout => {
      await click('[data-theme-gallery]');
      await click('dialog [data-reader-layout="' + layout + '"]');
      await click('dialog .rx-appearance-title [aria-label="关闭"]');
      assert.equal(await run(() => document.documentElement.dataset.readerLayout), layout);
      assert.equal(await run(() => JSON.parse(localStorage.getItem('readex-appearance-v1')).readerLayout), layout);
    };
    await until(() => run(() => [...document.querySelectorAll('[data-paper-row-id]')]
      .some(b => b.innerText.includes('Offline reading study'))), 'sample library');
    const motion = require('./readerMotion.smoke.cjs');
    await run(motion, 'library');
    await run(() => [...document.querySelectorAll('[data-paper-row-id]')].find(b => b.innerText.includes('Offline reading study'))
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await until(() => run(() => document.querySelector('.page[data-page-number="1"] .textLayer span') &&
      document.querySelector('.pq-reading-meter')?.textContent.includes('tokens')), 'indexed paper');
    await run(motion, 'reader');
    console.log('PASS: workspace and reader markers, interrupted panel exits, draft retention and instant reduced motion.');
    await click(newChat);
    await click(newChat);
    await click(history);
    const [source] = await chats();
    assert.deepEqual(await chats(), [source], 'No empty chat duplicates');
    await click(history);
    await selectLayout('page');
    assert.ok(await exists('.rx-bookplate'));
    await click('.pq-buddy-prompts button');
    assert.ok(await value());
    await run(s => document.querySelector(s).dispatchEvent(new KeyboardEvent('keydown',
      { key: 'Enter', isComposing: true, bubbles: true })), input);
    await wait(120);
    assert.equal(requests.length, 0, 'Suggestions and IME composition are local');
    await fill('How did they measure recall?');
    await start('.pq-ask-submit:enabled');
    await finish('Original one');
    await fill('What changed?');
    await start('.pq-ask-submit:enabled');
    pending('delta', { text: Array.from({ length: 36 }, (_, i) => 'Evidence row ' + i + '.').join('\n\n') });
    const distance = () => run(s => {
      const el = document.querySelector(s);
      return el.scrollHeight - el.scrollTop - el.clientHeight;
    }, scroll);
    await until(async () => (await body()).includes('Evidence row 35') && await distance() < 2, 'follow stream');
    await run(s => { document.querySelector(s).scrollTop -= 36; }, scroll);
    await until(() => exists('[data-chat-latest]'), 'scroll back');
    const offset = await run(s => document.querySelector(s).scrollTop, scroll);
    pending('delta', { text: '\n\nAdditional evidence.' });
    await until(async () => (await body()).includes('Additional evidence'), 'next delta');
    await wait(150);
    assert.ok(Math.abs(await run(s => document.querySelector(s).scrollTop, scroll) - offset) < 2, 'No scroll stealing');
    await click('[data-chat-latest]');
    await finish('Original two');
    await until(async () => await distance() < 2, 'resume following');
    await fill('Draft for the original chat');
    await click('.pq-reading-pin[aria-pressed="false"]');
    await start('[data-retry-answer][aria-label="另开对话重答"]');
    await finish('Different answer');
    assert.ok(!(await body()).includes('Original two'));
    assert.equal(await value(), '');
    assert.ok(await exists('.pq-reading-pin[aria-pressed="false"]'));
    assert.notEqual(requests[2].conversationId, requests[0].conversationId);
    assert.equal(requests[2].messages.length, 1);
    assert.equal(requests[0].conversationId, source);
    await click(history);
    assert.equal((await chats()).length, 2);
    await click(history);
    await click('[data-return-to-chat]');
    await until(() => exists('.pq-qa-spotlight[data-reader-role="user"]'), 'return to source question');
    assert.ok((await body()).includes('Original two'));
    assert.ok(await exists('.pq-reading-pin[aria-pressed="true"]'));
    assert.equal(await value(), 'Draft for the original chat');

    await start('[data-retry-answer][aria-label="重试"]');
    pending('delta', { text: 'Partial retry' });
    await until(async () => (await body()).includes('Partial retry'), 'partial retry');
    pending('error', { error: 'Simulated revision failure' });
    await until(async () => (await body()).includes('Original two'), 'recover previous answer');
    assert.ok(!(await body()).includes('Partial retry'));
    await click('[data-edit-question]');
    await fill('Edited opening question', '[data-edit-input]');
    await crop();
    await click(history);
    await click('[data-chat-session="' + requests[2].conversationId + '"] button');
    assert.equal(await value(), '');
    assert.ok(!await exists('[data-edit-input]'));
    await click(history);
    await click('.rx-draft-filter');
    await click('[data-chat-edit] button');
    await until(() => run(() => document.activeElement?.matches('[data-edit-input]')), 'resume inline edit');
    assert.equal(await value('[data-edit-input]'), 'Edited opening question');
    assert.equal(await value(), 'Draft for the original chat');
    assert.ok(await exists('.pq-reading-pin[aria-pressed="true"]'));
    await start('[data-send-edit]');
    assert.ok(!requests[4].messages[0].attachments?.length, 'Only the follow-up owns the crop');
    assert.ok(!JSON.stringify(requests[4]).includes('Draft for the original chat'));
    pending('delta', { text: 'Interrupted branch' });
    await click('.pq-assistant-composer [aria-label="停止生成"]');
    pending('aborted');
    await until(async () => (await value('[data-edit-input]')) === 'Edited opening question', 'restore cancelled edit');
    assert.equal(await value(), 'Draft for the original chat');
    assert.ok((await body()).includes('Original two'));
    await click(history);
    if (await exists('.rx-draft-filter[aria-pressed="true"]')) await click('.rx-draft-filter');
    assert.equal((await chats()).length, 2, 'No empty branch after cancellation');
    await click(history);
    await start('[data-send-edit]');
    await finish('Revised opening answer');
    assert.ok((await body()).includes('Edited opening question'));
    assert.ok(!(await body()).includes('What changed?'));
    await selectLayout('classic');
    assert.ok(!await exists('.rx-folio-title'));
    assert.ok((await body()).includes('Revised opening answer'));
    await fill('What is in this figure?');
    await crop();
    assert.ok(await exists('[data-buddy-scope="attachments"]'));
    await click('.pq-reader-sidebar-chat-area [aria-label="移除"]');
    assert.ok(await exists('[data-buddy-scope="auto"]'));
    await crop();
    await start('.pq-ask-submit:enabled');
    const shot = requests[6];
    assert.equal(shot.messages.length, 1);
    assert.equal(shot.messages[0].attachments.length, 1);
    assert.equal(shot.messages[0].attachments[0].kind, 'screenshot');
    assert.equal(shot.documentText, '');
    assert.equal(shot.title, '');
    await finish('Just the crop');
    assert.ok(await exists('[data-buddy-scope="auto"]'));
    assert.equal(requests.length, 7);
    await click('[data-return-to-chat]');
    assert.ok((await body()).includes('Original two'));
    assert.equal(await value(), 'Draft for the original chat');
    assert.ok(await exists('.pq-attachment-thumb img'), 'Keep the original follow-up and screenshot');
    assert.equal(requests.length, 7, 'Returning to the source is local');

    // If the user moves on before an earlier request fails, stay with them.
    await start('[data-retry-answer][aria-label="另开对话重答"]');
    await click(newChat);
    await fill('Independent unsent question');
    pending('error', { error: 'Branch failed in the background' });
    await wait(180);
    assert.equal(await value(), 'Independent unsent question');
    await click(history);
    assert.ok(!(await chats()).includes(requests[7].conversationId));
    await click('[data-chat-session="' + source + '"] button');
    assert.equal(await value(), 'Draft for the original chat');
    assert.ok((await body()).includes('Original two'));
    await start('[data-retry-answer][aria-label="重试"]');
    await finish('Replacement at the end');
    assert.equal(requests[8].conversationId, source, 'Tail revisions stay in this chat');
    assert.ok(!(await body()).includes('Original two'));
    assert.ok((await body()).includes('Original one'));
    assert.equal(await value(), 'Draft for the original chat');
    assert.equal(requests.length, 9);
    console.log('PASS: reversible book layout, IME, empty chats, locked context, partial retries, scroll, edit recovery, draft isolation, crop-only requests and independent branches.');
  }
  return { reply, exercise };
};
