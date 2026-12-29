// Executed inside the unprivileged, offline renderer by buddyReader.smoke.cjs.
// Start with two unsent PDF quotes and an existing chat, including a bad citation.
module.exports = async function exerciseBuddyInteractions() {
  const el = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (check, label) => {
    const deadline = Date.now() + 9000;
    while (!check()) {
      if (Date.now() > deadline) throw Error('Buddy interaction timed out: ' + label);
      await wait(60);
    }
  };
  const click = async selector => {
    await until(() => el(selector) && !el(selector).disabled, selector);
    el(selector).click();
    await wait(85);
  };
  const fill = (field, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  };
  const go = async page => {
    const jump = el('input[name=pqPageJump]');
    const viewport = el('.pdf-annotation-scroll');
    jump.value = String(page);
    jump.form.requestSubmit();
    await until(() => Math.abs(el('.page[data-page-number="' + page + '"]').getBoundingClientRect().top -
      viewport.getBoundingClientRect().top) < 2, 'read p.' + page);
    await wait(320);
  };
  const select = async (page, text) => {
    const span = () => all('.page[data-page-number="' + page + '"] .textLayer span')
      .find(node => !node.childElementCount && node.textContent.includes(text));
    await until(span, 'PDF text ' + text);
    const i = span().textContent.indexOf(text);
    const range = document.createRange();
    range.setStart(span().firstChild, i);
    range.setEnd(span().firstChild, i + text.length);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    const r = range.getBoundingClientRect();
    span().dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: r.right, clientY: r.bottom }));
    await until(() => el('[data-leave-question]'), 'selection toolbar');
  };
  const draft = () => el('.pq-assistant-composer textarea');
  const original = 'Private unsent draft';
  fill(draft(), original);
  const attachments = () => all('.pq-attachment-preview').map(b => b.title).join('|');
  const originalAttachments = attachments();
  const press = (key, ctrlKey = false) => document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }),
  );
  const opener = el('[data-tour="settings"]');
  opener.focus();
  opener.click();
  const search = () => el('.paperquay-settings input[aria-keyshortcuts]');
  await until(() => search() && document.activeElement === search(), 'settings autofocus');
  fill(search(), '备份');
  await until(() => el('#pref-backup')?.open, 'search expands the backup group');
  press('Enter');
  await until(() => document.activeElement.closest('#pref-backup'), 'focus the match');
  press('f', true);
  await until(() => document.activeElement === search(), 'settings capture find while a PDF is open');
  fill(search(), 'hermes');
  await until(() => el('#pref-local-cli')?.closest('[data-pref-match]'), 'lookup by CLI name');
  if (el('#pref-local-cli').textContent.trim() !== '本地 CLI' || !el('#pref-local-cli svg.lucide-plus')) {
    throw Error('Local CLI should have the same add action as an API provider');
  }
  fill(search(), '预热');
  await until(() => el('#pref-prewarm-reader-cli')?.closest('[data-pref-match]'), 'jump to local CLI');
  press('Escape');
  await until(() => search() && !search().value, 'first Escape clears only the query');
  press('Escape');
  await until(() => !search() && document.activeElement === opener, 'second Escape restores settings trigger');
  if (draft().value !== original || attachments() !== originalAttachments) throw Error('Settings lost the draft');
  if (el('.rx-reading-guide')) {
    await click('.rx-guide-trigger');
    await click('.rx-guide-reset');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(150);
  }
  await go(1);
  await select(1, 'Figure 1');
  await click('[data-leave-question]');
  fill(el('.rx-question-dialog textarea'), '图 1 里的趋势是什么？');
  for (const key of ['Tab', 'w', ',', 'k']) {
    press(key, true);
    await wait(100);
    if (el('.rx-question-dialog textarea')?.value !== '图 1 里的趋势是什么？' || el('.paperquay-settings')) {
      throw Error('Global shortcut escaped the question dialog: ' + key);
    }
  }
  await click('[data-save-question]');
  await go(2);
  if (el('[data-question-clue]')) throw Error('Matched a figure on the wrong page');
  await go(3);
  await click('[data-question-clue]');
  await click('[data-preview-pair]');
  const preview = el('.rx-question-dialog').innerText;
  if (!preview.includes('Trends across') || !preview.includes('tokens') || !preview.includes('第 1 页')) {
    throw Error('Quote pair preview is incomplete');
  }
  await click('[data-send-pair]');
  await until(() => all('[data-review-claims]').length === 4, 'quote pair answer');
  if (draft().value !== original || attachments() !== originalAttachments || !el('[data-buddy-scope=attachments]')) {
    throw Error('Isolated pair changed the existing draft or attachments');
  }
  await click('[data-question-clue]');
  await click('[data-solve-question]');
  await until(() => !el('[data-question-clue]'), 'resolved clue');
  await click('[data-questions]');
  await click('.rx-question-dialog summary');
  await click('.rx-question-row');
  await click('[data-solve-question]');
  await until(() => el('[data-question-clue]'), 'reopen question');

  const last = all('[data-review-claims]').at(-1);
  last.click();
  await until(() => el('.rx-claim-review [data-review-numbers]')?.innerText.includes('94%'), 'numeric warning');
  await click('.rx-claim-review nav button:last-child');
  await until(() => el('.rx-claim-review [data-evidence=elsewhere]'), 'incorrect page on second sentence');
  await click('.rx-claim-review nav button:last-child');
  if (el('.rx-claim-review [data-evidence]')) throw Error('Borrowed the preceding sentence’s source');
  await click('.rx-claim-review header button');
  await go(4);
  await select(4, '69');
  await click('[data-calculate]');
  await click('[data-pick-value=comparison]');
  await select(4, '81');
  await click('[data-calculate]');
  fill(el('[data-metric-name]'), 'Recall');
  fill(el('[data-metric-unit]'), '%');
  fill(el('[data-metric-direction]'), 'higher');
  await click('[data-run-metric]');
  const output = () => el('[data-metric-result]')?.innerText ?? '';
  if (!output().includes('12 个百分点') || !output().includes('17.39%')) throw Error('Comparison: ' + output());
  await click('.rx-calc-values > button');
  await click('[data-run-metric]');
  if (!output().includes('-14.81%')) throw Error('New baseline was not applied');
  fill(el('[data-metric-value=baseline]'), '0');
  await click('[data-run-metric]');
  if (!output().includes('基准不大于 0')) throw Error('Zero baseline not handled');
  await click('[data-attach-metric]');
  await until(() => all('.pq-attachment-preview').length === 3 && draft().value === original, 'append local result');
};
