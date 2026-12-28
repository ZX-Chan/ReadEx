// This final step runs in the same isolated test library as buddyReader.smoke.
const assert = require('node:assert/strict');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = function overviewQueue() {
  const calls = [];
  const writes = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });

  async function generate(options) {
    calls.push(options.title);
    await pending;
    if (calls.length === 2) throw new Error('Simulated regeneration failure');
    return {
      title: options.title, abstract: 'Demo', overview: calls.length > 2 ? 'A replacement outcome' : 'A cached outcome', background: 'Demo',
      researchProblem: 'Question', approach: 'Approach', experimentSetup: 'Setup', keyFindings: ['Test'],
      conclusions: 'Result', limitations: 'None', takeaways: ['Demo'], keywords: ['Overview'],
    };
  }

  async function exercise(window, dist, draftTest) {
    const run = (fn, ...args) => window.webContents.executeJavaScript('(' + fn + ')(...' + JSON.stringify(args) + ')', true);
    const until = async (fn, label) => {
      const end = Date.now() + 8000;
      while (!await fn()) {
        if (Date.now() >= end) throw Error('Overview test timeout: ' + label + ' ' + JSON.stringify({ calls, writes }));
        await wait(80);
      }
    };
    const click = async (selector, label) => {
      await until(() => run((s, text) => {
        const button = Array.from(document.querySelectorAll(s)).find(b =>
          !b.disabled && b.offsetWidth && (!text || b.innerText.includes(text)));
        button?.click();
        return !!button;
      }, selector, label), label || selector);
      await wait(150);
    };
    async function library() {
      await click('[data-tour="workspace-library"]');
      await until(() => run(() => document.querySelectorAll('[data-paper-row-id]').length >= 2), 'library rows');
    }
    async function open(id) {
      await until(() => run(target => {
        const row = Array.from(document.querySelectorAll('[data-paper-row-id]')).find(e => e.dataset.paperRowId === target);
        row?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        return !!row;
      }, id), 'open ' + id);
      await until(() => run(() => Array.from(document.querySelectorAll('.pq-reading-meter')).some(
        node => node.offsetWidth && node.textContent.includes('tokens'))), 'reading meter');
    }
    async function toggle() {
      await click('[data-tour="settings"]');
      await click('.rx-prefs-nav button', 'Buddy 与概览');
      await click('#pref-auto-overview');
    }
    const close = () => click('.paperquay-settings header [aria-label="关闭"]');
    await window.loadFile(dist);
    await library();
    const ids = await run(() => Array.from(document.querySelectorAll('[data-paper-row-id]'))
      .filter(e => e.innerText.includes('Anthology')).map(e => e.dataset.paperRowId));
    assert.equal(ids.length, 2);
    for (const id of ids) {
      await open(id);
      await draftTest.mark(window.webContents, id === ids[0] ? 'This study compares' : 'We measure');
      await library();
    }
    await open(ids[1]);
    await require('./readerDividers.smoke.cjs')(window.webContents);
    await draftTest.exercise(window.webContents);
    await library();
    console.log('PASS: assistant and split drag alignment, limits, cancel, blur and right click.');
    assert.equal(calls.length, 0);
    await toggle();
    await until(() => calls.length > 0, 'pending first overview');
    await wait(480);
    assert.equal(calls.length, 1, 'two readers must respect concurrency one');
    await click('#pref-auto-overview');
    finish();
    await until(() => writes.length === 1, 'first result saved');
    await close();
    await wait(900);
    assert.equal(calls.length, 1, 'turning off the switch must prevent further requests');

    // A new renderer clears the in-memory job map and must reuse the verified cache.
    await window.loadFile(dist);
    await library();
    await open(writes[0]);
    await toggle();
    await close();
    await click('button[aria-label="概览"]');
    await until(() => run(() => document.body.innerText.includes('A cached outcome')), 'restored overview');
    await wait(950);
    assert.equal(calls.length, 1);
    assert.equal(writes.length, 1);

    const request = () => click('[data-tour="generate-summary"]');
    const confirm = label => click('[role="dialog"][aria-label="重新生成概览？"] button', label);
    await request();
    await confirm('取消');
    assert.equal(calls.length, 1);
    await request();
    await confirm('确认重新生成');
    await until(() => run(() => document.body.innerText.includes('Simulated regeneration failure')), 'generation error');
    assert.ok(await run(() => document.body.innerText.includes('A cached outcome')));
    assert.equal(writes.length, 1);
    await request();
    await confirm('确认重新生成');
    await until(() => run(() => document.body.innerText.includes('A replacement outcome')), 'replacement');
    assert.equal(calls.length, 3);
    assert.equal(writes.length, 2);
  }
  return { generate, writes, exercise };
};
