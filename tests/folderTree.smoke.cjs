// Isolated in the conversation fixture, without changing the main notes suite.
exports.seed = async backend => {
  const create = (name, parentId) => backend.invoke('library_create_category', { request: { name, parentId } });
  const root = await create('Papers');
  const child = await create('Systems', root.id);
  await create('Databases', child.id);
  await create('Methods');
  await create('Surveys');
  await backend.invoke('notes_save_folders', { folders: [
    { id: 'topic', name: 'Topic', parentId: null },
    { id: 'method', name: 'Method', parentId: 'topic' },
  ] });
  for (const [title, folderId] of [['Needle in a folder', 'method'], ['Unfiled', null]]) {
    await backend.invoke('notes_create', { request: { title, type: 'standalone', folderId, content: title } });
  }
};

exports.exercise = async (contents, backend) => {
  await contents.executeJavaScript('(' + checkTree.toString() + ')()', true);
  const rows = await backend.invoke('library_list_categories');
  if (rows.find(row => row.name === 'Methods')?.parentId !== null) throw Error('Cancelled move changed a parent');
  const systems = rows.find(row => row.name === 'Systems');
  if (!systems || rows.find(row => row.name === 'Surveys')?.parentId !== systems.id) throw Error('Valid drop not applied');
  console.log('PASS: nested folder motion, keyboard focus, quick reopen, drag dwell, drag cancellation, search and reduced motion.');
};

async function checkTree() {
  const find = selector => document.querySelector(selector);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, message) => { if (!ok) throw Error('Folder tree: ' + message); };
  const until = async (test, label) => {
    for (let i = 0; i < 100; i++) {
      if (test()) return;
      await wait(50);
    }
    throw Error('Folder tree: ' + label);
  };
  const key = (button, key) => button.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const row = name => find('[data-paperquay-category-name="' + name + '"]');
  const papers = () => row('Papers');
  await until(() => row('Databases'), 'initial library');
  const label = papers().querySelector('[data-branch-label]');
  const toggle = papers().querySelector('[data-branch-toggle]');
  const branch = papers().nextElementSibling;
  const initial = find('.pq-library-nav [aria-current=page]');
  const root = document.documentElement;
  const motion = root.dataset.animations !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settle = fold => Promise.allSettled(fold.getAnimations().map(animation => animation.finished));
  label.focus();
  key(label, 'ArrowRight');
  check(document.activeElement === row('Systems').querySelector('[data-branch-label]'), 'move to first child');
  key(document.activeElement, 'ArrowLeft');
  await until(() => !row('Databases'), 'collapse nested row');
  key(document.activeElement, 'ArrowLeft');
  check(document.activeElement === label, 'return to parent');
  toggle.click();
  await wait(0);
  check(branch.inert, 'closing branch must not accept focus');
  if (motion) check(branch.getAnimations().some(a => a.transitionProperty === 'grid-template-rows'), 'grid transition');
  key(label, 'ArrowDown');
  check(document.activeElement === row('Methods').querySelector('[data-branch-label]'), 'skip closing descendants');
  toggle.click();
  await until(() => !branch.inert && row('Systems'), 'interrupted close');
  await settle(branch);
  check(!row('Databases') && !branch.inert && branch.offsetHeight > 20, 'remember nested collapse');
  check(initial === find('.pq-library-nav [aria-current=page]'), 'expansion must not select a collection');
  const previous = root.dataset.animations;
  try {
    root.dataset.animations = 'off';
    toggle.click();
    await wait(0);
    check(!row('Systems') && !branch.offsetHeight && !branch.getAnimations().length, 'instant collapse');
    toggle.click();
    await wait(0);
    check(row('Systems') && !branch.inert && !branch.getAnimations().length, 'instant expansion');
  } finally {
    if (previous === undefined) delete root.dataset.animations;
    else root.dataset.animations = previous;
  }

  // A pointer cancellation, focus loss or Escape must never commit a drop.
  const point = (name, target, at) => {
    const rect = at.getBoundingClientRect();
    target.dispatchEvent(new PointerEvent(name, { bubbles: true, pointerId: 8, button: 0,
      clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 }));
  };
  for (const reason of ['pointercancel', 'Escape', 'blur']) {
    const source = row('Methods');
    point('pointerdown', source, source);
    point('pointermove', window, papers());
    await until(() => document.body.style.cursor === 'grabbing', 'drag begins');
    if (reason === 'Escape') key(window, 'Escape');
    else if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    else point('pointercancel', window, papers());
    check(document.body.style.cursor !== 'grabbing', 'drag cancelled on ' + reason);
    point('pointerup', window, papers());
  }

  point('pointerdown', row('Surveys'), row('Surveys'));
  point('pointermove', window, row('Systems'));
  await until(() => row('Databases'), 'hover a collapsed collection');
  point('pointerup', window, row('Systems'));
  await until(() => row('Surveys')?.closest('[data-fold]') === row('Systems').nextElementSibling, 'drop inside a collection');

  check(initial === find('.pq-library-nav [aria-current=page]'), 'moving a folder changed the library filter');
  find('[data-tour=workspace-notes]').click();
  const notes = selector => find('.pq-notes-workspace ' + selector);
  const folder = name => Array.from(document.querySelectorAll('.pq-notes-workspace [data-branch-label]'))
    .find(el => el.textContent.includes(name));
  const input = () => notes('input[placeholder="搜索笔记"]');
  const search = value => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  };
  await until(() => folder('Method') && folder('Unfiled'), 'note folder fixtures');
  const topic = folder('Topic');
  const arrow = topic.previousElementSibling;
  arrow.click();
  await until(() => !folder('Method'), 'close note folder');
  search('Needle');
  await until(() => folder('Needle') && !folder('Unfiled'), 'find nested note');
  arrow.click();
  await until(() => !folder('Needle'), 'collapse a match during search');
  arrow.click();
  await until(() => folder('Needle'), 'reopen a match');
  input().focus();
  key(input(), 'Escape');
  await until(() => !input().value && folder('Unfiled') && !folder('Method'), 'restore unfiltered state');
  search('Needle');
  await until(() => folder('Needle'), 'find nested note again');
  notes('[aria-label="清空搜索"]').click();
  await until(() => document.activeElement === input() && folder('Unfiled') && !folder('Method'), 'clear and refocus');
  const drag = new DataTransfer();
  const send = (target, type) => target.dispatchEvent(new DragEvent(type, { dataTransfer: drag, bubbles: true, cancelable: true }));
  const note = folder('Unfiled');
  send(note, 'dragstart');
  await wait(40);
  send(topic, 'dragover');
  await wait(50);
  send(topic, 'dragleave');
  await wait(500);
  check(!folder('Method'), 'passing over a folder should leave it closed');
  send(topic, 'dragover');
  await until(() => folder('Method'), 'hover to expand');
  send(note, 'dragend');
  check(!folder('Needle'), 'search must not change nested expansion');
  find('[data-tour=workspace-library]').click();
  await until(() => row('Papers'), 'return from notes');
}
