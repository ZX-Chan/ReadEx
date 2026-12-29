const assert = require('node:assert/strict');

module.exports = async function exerciseNotes(window, backend) {
  const source = '# Findings\n\n**Result**\n\n| Test | Score |\n| --- | --- |\n| A | 1 |\n\n$x_i$';
  const fixtures = [];
  const read = id => backend.invoke('notes_get', { id });
  for (let i = 0; i < 20; i++) {
    const content = i === 0 ? source : '## Item ' + i;
    const contentJson = i % 2 ? null : { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: content }] },
    ] };
    fixtures.push(await backend.invoke('notes_create', { request: {
      title: 'Fixture ' + i, type: 'standalone', content, contentText: content, contentJson,
    } }));
  }
  const ids = fixtures.map(item => item.id);
  const renderer = (fn, ...args) => window.webContents.executeJavaScript(
    '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', true);
  await renderer(exerciseDirectory, ids, source);
  for (const note of fixtures) {
    assert.deepEqual(await read(note.id), note, 'Browsing must leave ' + note.title + ' unchanged');
  }
  const changed = source + '\n\n## Revised';
  await renderer(editSource, ids[0], changed);
  const updated = await read(ids[0]);
  assert.equal(updated.content, changed);
  assert.equal(updated.contentJson, null);
  assert.deepEqual(await read(ids[1]), fixtures[1]);
  const lastEdit = changed + '\n\nLeft before autosave';
  await renderer(switchWhileSaving, ids, lastEdit);
  assert.equal((await read(ids[0])).content, lastEdit);
  assert.deepEqual(await read(ids[19]), fixtures[19]);
  const renamed = await read(ids[2]);
  assert.equal(renamed.title, 'Renamed');
  assert.deepEqual(renamed.contentJson, fixtures[2].contentJson, 'Renaming in source mode must preserve the original document');
  assert.match(JSON.stringify((await read(ids[3])).contentJson), /"type":"bold"/);
  const size = window.getSize();
  try {
    window.setSize(750, 780);
    await renderer(compactDirectory);
  } finally {
    window.setSize(...size);
  }
  console.log('PASS: 20 read-only notes, keyboard, source, filter, immediate switch, metadata-only save, Markdown paste and narrow window.');
};

async function exerciseDirectory(ids, source) {
  const root = '.pq-notes-workspace ';
  const row = id => document.querySelector('[data-directory-note="' + id + '"]');
  const preview = id => document.querySelector('[data-note-preview="' + id + '"] .ProseMirror');
  const inEditor = () => document.querySelector(root + '[contenteditable=true].ProseMirror');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (test, label) => {
    for (let n = 0; n < 140; n++) {
      if (test()) return;
      await wait(50);
    }
    throw Error('Notes timeout at ' + label + ' / ' + document.querySelector(root)?.innerText.slice(0, 210));
  };
  const key = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const directory = () => document.querySelector('[data-tour="workspace-notes"]').click();
  directory();
  await until(() => ids.every(row), 'open directory with uncategorized notes visible');
  for (const id of ids) {
    row(id).click();
    await until(() => preview(id) && row(id)?.getAttribute('aria-current') === 'true', 'preview');
    if (preview(id).isContentEditable || inEditor()) throw Error('Single click opened an editor');
  }
  const [first, second] = [...document.querySelectorAll('[data-directory-note]')];
  first.focus();
  key(first, 'ArrowDown');
  await until(() => preview(second.dataset.directoryNote) && document.activeElement === second, 'Down');
  key(second, 'ArrowUp');
  await until(() => preview(first.dataset.directoryNote) && document.activeElement === first, 'Up');
  row(ids[0]).click();
  await until(() => ['h1', 'strong', 'table', '.katex'].every(s => preview(ids[0])?.querySelector(s)), 'render old Markdown');
  row(ids[0]).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await until(() => inEditor()?.querySelector('h1'), 'double click to edit');
  const mode = text => [...document.querySelectorAll(root + 'button')].find(el => el.innerText.trim() === text);
  mode('源码').click();
  await until(() => document.querySelector(root + 'textarea')?.value === source, 'original Markdown');
  mode('文档').click();
  await until(() => inEditor()?.querySelector('table'), 'back to document');
  await wait(1000);
  directory();
  await until(() => row(ids[1]), 'return to directory');
  row(ids[1]).click();
  key(row(ids[1]), 'Enter');
  await until(() => inEditor()?.querySelector('h2')?.textContent === 'Item 1', 'Enter edits the selected note');
  directory();
  await until(() => row(ids[0]), 'return again');
  row(ids[0]).click();
  await until(() => preview(ids[0]), 'return to old Markdown');
  const rect = row(ids[0]).getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight) throw Error('Lost the selected note on return');
}

async function compactDirectory() {
  const find = selector => document.querySelector('.pq-notes-workspace ' + selector);
  const until = async (test, label) => {
    for (let n = 0; n < 100; n++) {
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Compact notes timeout at ' + label);
  };
  const directory = () => find('button[title="笔记目录"]');
  document.querySelector('[data-tour="workspace-notes"]').click();
  await until(directory, 'sidebar button');
  directory().click();
  await until(() => find('[data-directory-note][aria-current=true]'), 'selection restored');
  const [first, second] = document.querySelectorAll('[data-directory-note]');
  first.focus();
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await until(() => second.isConnected && second.getAttribute('aria-current') === 'true', 'keep browsing');
  second.click();
  await until(() => !second.isConnected && find('[data-note-preview="' + second.dataset.directoryNote + '"]'), 'tap to preview');
  directory().click();
  await until(() => find('[data-directory-note]'), 'reopen sidebar');
  const drawer = find('[data-drawer=left]');
  await Promise.allSettled(drawer.getAnimations({ subtree: true })
    .filter(a => a instanceof CSSTransition).map(a => a.finished));
  find('[data-directory-note]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await until(() => drawer.inert || !drawer.isConnected, 'deactivate drawer');
  if (document.activeElement !== directory()) throw Error('Escape should restore focus to the directory toggle');
  await until(() => !find('[data-directory-note]'), 'close sidebar with Escape');
  document.querySelector('[data-tour="workspace-library"]').click();
}

async function editSource(id, changed) {
  const find = selector => document.querySelector('.pq-notes-workspace ' + selector);
  const until = async (test, label) => {
    for (let n = 0; n < 140; n++) {
      if (test()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Notes timeout at ' + label);
  };
  find('[data-note-edit]').click();
  await until(() => find('[contenteditable=true] h1'), 'edit button');
  const mode = text => [...document.querySelectorAll('.pq-notes-workspace button')].find(el => el.innerText.trim() === text);
  mode('源码').click();
  await until(() => find('textarea'), 'source editor');
  const field = find('textarea');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, changed);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  const save = () => find('[title="Ctrl / Cmd + S"]');
  await until(() => save()?.disabled === false, 'save enabled');
  save().click();
  await until(() => find('[role=status]')?.innerText.includes('已保存'), 'save source');
  mode('文档').click();
  await until(() => find('[contenteditable=true] h2')?.textContent === 'Revised', 'updated document');
  document.querySelector('[data-tour="workspace-notes"]').click();
  await until(() => find('[data-note-preview="' + id + '"] .ProseMirror h2')?.textContent === 'Revised', 'saved preview');
}

async function switchWhileSaving(ids, lastEdit) {
  const find = selector => document.querySelector('.pq-notes-workspace ' + selector);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (test, label) => {
    for (let n = 0; n < 140; n++) {
      if (test()) return;
      await wait(50);
    }
    throw Error('Notes timeout at ' + label + ' / ' + document.querySelector('.pq-notes-workspace')?.innerText.slice(0, 160));
  };
  const fill = (field, text) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const search = () => find('input[aria-label="搜索笔记"]');
  const other = () => find('[data-directory-note="' + ids[19] + '"]');
  fill(search(), 'Fixture 19');
  await until(() => other() && document.querySelectorAll('[data-directory-note]').length === 1, 'filter notes');
  document.querySelector('[data-active-tab][title="Fixture 0"]').click();
  await until(() => find('[aria-label="笔记标题"]')?.value === 'Fixture 0' &&
    find('[contenteditable=true] h2')?.textContent === 'Revised', 'edit note outside filter');
  const mode = text => [...document.querySelectorAll('.pq-notes-workspace button')].find(el => el.innerText.trim() === text);
  mode('源码').click();
  await until(() => find('textarea[aria-label="Markdown 源码"]'), 'source of filtered note');
  fill(find('textarea'), lastEdit);
  await until(() => find('[title="Ctrl / Cmd + S"]:enabled'), 'pending source edit');
  document.querySelector('[data-tour="workspace-notes"]').click();
  await until(other, 'filtered directory');
  other().click();
  await wait(1100);
  if (!find('[data-note-preview="' + ids[19] + '"]')) throw Error('Background save changed the selection');
  fill(search(), '');
  await until(() => find('[data-directory-note="' + ids[0] + '"]'), 'clear filter');
  find('[data-directory-note="' + ids[2] + '"]').click();
  await until(() => find('[data-note-preview="' + ids[2] + '"]'), 'next note');
  find('[data-note-edit]').click();
  await until(() => find('[aria-label="笔记标题"]')?.value === 'Fixture 2' && mode('源码'), 'edit next note');
  mode('源码').click();
  await until(() => find('textarea'), 'source for renaming');
  fill(find('[aria-label="笔记标题"]'), 'Renamed');
  await until(() => find('[title="Ctrl / Cmd + S"]:enabled'), 'renaming ready');
  find('[title="Ctrl / Cmd + S"]').click();
  await until(() => find('[role=status]')?.innerText.includes('已保存'), 'rename');
  document.querySelector('[data-tour="workspace-notes"]').click();
  await until(() => find('[data-directory-note="' + ids[3] + '"]'), 'return for paste');
  find('[data-directory-note="' + ids[3] + '"]').dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
  const editable = () => find('.ProseMirror[contenteditable=true]');
  await until(() => editable()?.querySelector('h2')?.textContent === 'Item 3', 'document before paste');
  editable().focus();
  const range = document.createRange();
  range.selectNodeContents(editable());
  range.collapse(false);
  document.getSelection().removeAllRanges();
  document.getSelection().addRange(range);
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', '## Pasted heading\n\n**Bold text**');
  editable().dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  await until(() => editable()?.querySelector('strong')?.textContent === 'Bold text' &&
    [...editable().querySelectorAll('h2')].some(h => h.textContent === 'Pasted heading'), 'paste Markdown');
  await until(() => find('[role=status]')?.innerText.includes('已保存'), 'autosave rich document');
  document.querySelector('[data-tour="workspace-library"]').click();
}
