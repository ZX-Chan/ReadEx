// Uses two mock sends. A reply fails while a new draft is being written, then
// the user restores the earlier draft and explicitly retries in its own chat.
const assert = require('node:assert/strict');

module.exports = function draftExercise() {
  const requests = [];
  let rejectFirst;

  function reply(event, args) {
    requests.push(args.options);
    const send = (kind, extra) => event.sender.send('paperquay:event', 'paperquay://qa-stream',
      { kind, requestId: args.requestId, ...extra });
    if (requests.length === 1) {
      return new Promise(resolve => {
        rejectFirst = () => { send('error', { error: 'Simulated delayed reply failure' }); resolve(); };
      });
    }
    send('delta', { text: 'Comparison retry received.' });
    send('done');
  }

  async function mark(contents, text) {
    await contents.executeJavaScript('(' + (async text => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      async function ready(read) {
        for (let i = 0; i < 120; i++) {
          const value = read();
          if (value) return value;
          await wait(60);
        }
        throw Error('Waiting for a PDF highlight: ' + text);
      }
      const visible = selector => [...document.querySelectorAll(selector)].find(el => el.offsetWidth);
      const span = await ready(() => [...document.querySelectorAll('.page[data-page-number="1"] .textLayer span')]
        .find(el => el.offsetWidth && !el.childElementCount && el.textContent.includes(text)));
      const selection = document.createRange();
      selection.selectNodeContents(span);
      getSelection().removeAllRanges();
      getSelection().addRange(selection);
      const button = await ready(() => visible('button[aria-label^="高亮："]'));
      button.click();
      await ready(() => visible('[data-mark-segment]'));
      await wait(420);
    }).toString() + ')(' + JSON.stringify(text) + ')', true);
  }

  async function exercise(contents, { snap, otherTitle = 'Anthology' } = {}) {
    const run = (fn, ...args) => contents.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', true);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function until(fn, label) {
      const end = Date.now() + 6500;
      while (!await fn()) {
        if (Date.now() >= end) throw Error('Draft test timeout at ' + label);
        await wait(60);
      }
    }
    const find = (selector, text = '', act = false) => run((selector, text, act) => {
      const n = [...document.querySelectorAll(selector)].find(n => n.offsetWidth && !n.disabled && n.innerText.includes(text));
      if (act) n?.click();
      return !!n;
    }, selector, text, act);
    const click = async (selector, text = '') => {
      await until(() => find(selector, text, true), selector + ' ' + (text || ''));
      await wait(130);
    };
    const fill = async (selector, text) => {
      await until(() => find(selector), selector);
      await run((selector, text) => {
        const field = [...document.querySelectorAll(selector)].find(n => n.offsetWidth);
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }, selector, text);
      await wait(110);
    };
    const field = '.pq-assistant-composer textarea';
    const value = () => run(s => document.querySelector(s).value, field);
    const files = () => run(() => [...document.querySelectorAll('.pq-attachment-preview')].filter(n => n.offsetWidth).map(n => n.title));
    const history = 'button[aria-label="历史记录"]';
    const select = async term => {
      await click(history);
      await click('.rx-draft-filter');
      await fill('.pq-history-search input', term);
      await click('[data-chat-draft] button', term);
    };
    const choosePaper = async (paper, draft) => {
      await click('button', '对比文库');
      const picker = '[data-comparison-picker]';
      await fill(picker + ' input', paper);
      await until(() => find(picker + ' article', paper), 'local title lookup');
      await wait(160);
      if (snap) await snap(draft ? 'picker' : 'attach');
      assert.ok(await run(() => {
        const box = document.querySelector('[data-comparison-picker]').getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1;
      }), 'Keep comparison actions inside the window');
      await click(picker + ' article button', draft ? '起草对比' : '加入当前');
    };
    const first = 'Conference sample A';
    const second = 'Conference sample B';
    const original = 'Private unsent outline';
    const follow = 'Keep this follow-up';
    await fill(field, original);
    await choosePaper(first, true);
    await until(async () => (await value()).includes(first), 'staged comparison');
    const prompt = await value();
    assert.equal((await files()).length, 1);
    assert.equal(requests.length, 0, 'Preparing a comparison must be local');
    await click(history);
    await until(() => find('.rx-draft-filter', '2'), 'two drafts in the same paper');
    if (snap) await snap('history');
    await click('[data-chat-draft] button[aria-label^="删除"]');
    await click('.rx-delete-chat button', '取消');
    await click('[data-chat-draft] button', original);
    assert.equal(await value(), original);
    assert.deepEqual(await files(), []);
    await select(first);
    assert.equal(await value(), prompt);
    const send = () => run(() => {
      const button = document.querySelector('.pq-ask-submit');
      button.click();
      button.click();
    });
    await send();
    await until(() => !!rejectFirst, 'delayed request');
    await fill(field, follow);
    await choosePaper(second, false);
    await select(original);
    assert.equal(requests.length, 1, 'No duplicate send on double click');
    rejectFirst();
    await wait(320);
    assert.equal(await value(), original);
    assert.deepEqual(await files(), []);
    await select(follow);
    await until(() => find('[data-swap-draft]'), 'recoverable question');
    if (snap) await snap('recovery');
    assert.equal(await value(), follow);
    assert.deepEqual(await files(), ['预览 · ' + second]);
    await click('[data-swap-draft]');
    assert.equal(await value(), prompt);
    assert.deepEqual(await files(), ['预览 · ' + first]);
    assert.equal(requests.length, 1);
    await send();
    await until(() => find('.pq-reader-sidebar-chat-scroll', 'Comparison retry received.'), 'retried response');
    await click('[data-swap-draft]');
    assert.equal(await value(), follow);
    assert.deepEqual(await files(), ['预览 · ' + second]);
    assert.equal(requests.length, 2);
    for (const request of requests) {
      assert.equal(request.messages.length, 1);
      assert.equal(request.messages[0].attachments.length, 1);
      assert.ok(request.messages[0].attachments[0].textContent.includes(first));
      assert.doesNotMatch(JSON.stringify(request.messages), /Private unsent outline|Keep this follow-up|Conference sample B/);
    }
    console.log('PASS: local comparison, searchable drafts, cancel deletion, isolated failure and manual retry.');

    await click('button', '对比文库');
    await click('[data-compare-clips]');
    await fill('[data-comparison-picker] input', otherTitle);
    await until(() => find('[data-comparison-picker] article', otherTitle), 'specific highlighted paper');
    await click('[data-review-pair]');
    await until(() => find('[data-clip-pair]'), 'read highlights side by side');
    if (snap) await snap('paired');
    const contrast = await run(() => {
      const style = getComputedStyle(document.querySelector('[data-compose-pair]'));
      const ctx = document.createElement('canvas').getContext('2d');
      const luminance = color => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(v => v / 255)
          .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const text = luminance(style.color), background = luminance(style.backgroundColor);
      return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
    });
    assert.ok(contrast >= 4.5, 'Pair action contrast ' + contrast.toFixed(1));
    console.log('Pair action contrast', contrast.toFixed(2));
    const quotes = await run(() => [...document.querySelectorAll('[data-clip-pair] blockquote')].map(el => el.innerText));
    assert.equal(quotes.length, 2);
    assert.match(quotes.join(' '), /This study compares/);
    assert.match(quotes.join(' '), /We measure/);
    await click('[data-compose-pair]');
    await until(() => find('[data-buddy-scope=attachments]'), 'highlights only');
    if (snap) await snap('pair-draft');
    assert.equal((await files()).length, 2);
    assert.equal(requests.length, 2);
    await send();
    await until(() => requests.length === 3, 'explicit highlight comparison send');
    await until(() => find('.pq-reader-sidebar-chat-scroll', 'Comparison retry received.'), 'highlight response');
    const pair = requests[2];
    assert.equal(pair.title, '');
    assert.equal(pair.documentText, '');
    assert.equal(pair.messages.length, 1);
    assert.equal(pair.messages[0].attachments.length, 2);
    const [a, b] = pair.messages[0].attachments;
    assert.ok(a.textContent.endsWith(quotes[0]) && b.textContent.endsWith(quotes[1]));
    assert.equal(a.pdfLocation.pageNumber, 1);
    assert.equal(b.pdfLocation, undefined);
    assert.doesNotMatch(JSON.stringify(pair.messages), /Private unsent outline|Keep this follow-up|Conference sample B/);
    assert.equal(requests.length, 3);
    console.log('PASS: two actual PDF highlights across papers, local review, explicit send without PDF body or chat history.');
  }
  return { exercise, reply, mark };
};
