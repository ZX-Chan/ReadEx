// Executed inside the isolated renderer with the real library IPC.
module.exports = async function exerciseOrganization(withProposal = false) {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const visible = selector => [...document.querySelectorAll(selector)].filter(node => node.offsetWidth && node.offsetHeight);
  const pick = (selector, label = '') => visible(selector).find(n => !n.disabled && n.innerText.includes(label));
  const until = async (check, label) => {
    const deadline = Date.now() + 9000;
    while (!check()) {
      if (Date.now() > deadline) throw Error('Organization test timed out at ' + label);
      await wait(80);
    }
  };
  const click = async (selector, label) => {
    await until(() => pick(selector, label), selector + ' ' + (label || ''));
    pick(selector, label).click();
    await wait(120);
  };
  await click('[data-tour="workspace-agent"]');
  const field = 'form.pq-chat-composer textarea';
  await until(() => pick(field), 'library Buddy composer');
  const task = '给选中的论文打标签 RAG、待复现，归到 检索/重排';
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(pick(field), task);
  pick(field).dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => pick('[data-local-action]'), 'local command indicator');
  const send = 'form.pq-chat-composer button[type=submit]';
  await click(send);
  await click('button[aria-pressed]', 'Conference sample A');
  await click('button[aria-pressed]', 'Conference sample B');
  if (pick('.rx-organize')) throw Error('Missing scope must never default to all papers');
  await click(send);
  await until(() => visible('.rx-org-row').length === 2, 'two selected papers');
  const rows = visible('.rx-org-row');
  const expected = rows[1].querySelector('strong').innerText;
  rows[0].querySelector('input').click();
  await until(() => pick('[data-org-apply]', '1'), 'exclude one paper');
  await click('.rx-organize footer button', '取消');
  if (pick(field).value !== task) throw Error('Cancel must preserve the original prompt');
  await click(send);
  await until(() => visible('.rx-org-row').length === 2, 'reopen organization');
  visible('.rx-org-row input')[0].click();
  await click('[data-org-apply]', '1');
  await until(() => pick('[data-org-undo]'), 'receipt');
  if (pick(field).value) throw Error('Applied command retained in composer');
  await click('[data-org-undo]');
  await until(() => !pick('.rx-organize'), 'undo');
  if (withProposal) {
    await click('button', '按研究主题给选中的论文建议分类');
    await until(() => pick('[data-metadata-task]'), 'metadata-only suggestion');
    await click(send);
    await click('button', '核对变更');
    await until(() => visible('.rx-org-row').length === 2, 'review model proposal');
    const summary = pick('.rx-organize').innerText;
    if (!summary.includes('视觉 / 检索') || !summary.includes('语音 / 检索') || summary.includes('Unexpected')) {
      throw Error('Incorrect folder or unexpected field in preview');
    }
    await click('.rx-org-row button[aria-label^="编辑"]', '');
    const entry = pick('[data-org-tags]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(entry, '核对后再读');
    entry.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => pick('.rx-org-row', '核对后再读'), 'edited proposal');
    await click('[data-org-apply]', '2');
    await until(() => pick('[data-org-undo]'), 'model plan receipt');
    await click('[data-org-undo]');
    await until(() => !pick('.rx-organize'), 'model plan undo');
    await until(() => document.body.innerText.includes('已撤销整理'), 'completed plan');
  }
  await click('[data-tour="workspace-library"]');
  await until(() => pick('[data-paper-row-id]'), 'back in library');
  return expected;
};
