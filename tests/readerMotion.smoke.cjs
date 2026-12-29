// Exercise actual interaction and computed motion in the isolated Electron reader.
// Wait for transitions by their finished promises, including interrupted exits.
module.exports = async function checkMotion(stage) {
  const find = s => document.querySelector(s);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (pass, label) => { if (!pass) throw Error('Motion: ' + label); };
  const until = async (predicate, label) => {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await wait(50);
    }
    throw Error('Motion: ' + label);
  };
  const click = async selector => {
    const button = find(selector);
    check(button, selector);
    button.click();
    await wait(0);
  };
  const root = document.documentElement;
  const enabled = root.dataset.animations !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const marker = selector => {
    const item = find(selector);
    const group = item.closest('[data-marker]');
    check(group, 'missing marker at ' + selector);
    const css = getComputedStyle(group);
    for (const [name, value] of Object.entries({ x: item.offsetLeft, y: item.offsetTop, w: item.offsetWidth, h: item.offsetHeight })) {
      check(parseFloat(css.getPropertyValue('--rx-' + name)) === value, 'misplaced ' + selector + ' ' + name);
    }
    return group;
  };
  const transitions = el => el.getAnimations().filter(a => a instanceof CSSTransition);
  const settle = el => Promise.allSettled(transitions(el).map(a => a.finished));
  if (stage === 'library') {
    await until(() => find('[data-tour=workspace-library][aria-current]'), 'start in library');
    const nav = marker('[data-tour=workspace-library]');
    await Promise.allSettled(nav.getAnimations({ subtree: true })
      .filter(a => a.transitionProperty === 'translate').map(a => a.finished));
    await click('[data-tour=workspace-notes]');
    await until(() => find('[data-tour=workspace-notes][aria-current]'), 'open notes');
    marker('[data-tour=workspace-notes]');
    // Chromium exposes the ::before transition through the subtree.
    if (enabled) check(nav.getAnimations({ subtree: true }).some(a => a.transitionProperty === 'translate'
      && a.effect.pseudoElement === '::before'), 'workspace marker does not travel');
    await click('[data-tour=workspace-library]');
    await until(() => find('[data-tour=workspace-library][aria-current]'), 'return to library');
    marker('[data-tour=workspace-library]');
    await click('[data-tour=settings]');
    const settings = '.rx-prefs-nav button[aria-current=true]';
    await until(() => find(settings), 'settings open');
    marker(settings);
    await click('.rx-prefs-nav > div:first-child button:nth-of-type(2)');
    marker(settings);
    await click('.rx-prefs-nav > div:first-child button:first-of-type');
    await until(() => find('#pref-enable-animations'), 'appearance settings');
    await click('#pref-enable-animations');
    await until(() => root.dataset.animations === 'off', 'disable animations');
    await click('.rx-prefs-nav > div:first-child button:nth-of-type(2)');
    check(!marker(settings).getAnimations({ subtree: true }).some(a => a.transitionProperty === 'translate'),
      'disabled marker still travels');
    await click('.rx-prefs-nav > div:first-child button:first-of-type');
    await click('#pref-enable-animations');
    await until(() => root.dataset.animations === 'on', 'restore animations');
    await click('.paperquay-settings header [aria-label="关闭"]');
    await until(() => !find(settings), 'close settings');
    return;
  }

  const chat = '.rx-assistant-rail button[title="问答"]';
  const info = '.rx-assistant-rail button[title="信息"]';
  const panel = find('[data-pq-assistant-panel]');
  const openOutline = '.pq-navigation-controls button:first-child';
  const closeOutline = '.pq-navigation-header > button';
  const nav = '.pq-pdf-navigation';
  const text = document.querySelector('.pq-assistant-composer textarea');
  const fill = str => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(text, str);
    text.dispatchEvent(new Event('input', { bubbles: true }));
  };
  fill('Unsent');
  await wait(80);
  await click(info);
  await until(() => find(info).getAttribute('aria-pressed') === 'true', 'select info');
  marker(info);
  await click(info);
  await until(() => panel.inert, 'close disables focus');
  if (enabled) check(transitions(panel).some(t => t.transitionProperty === 'width'), 'missing close transition');
  await click(chat);
  await until(() => !panel.inert && panel.querySelector('textarea'), 'interrupt close');
  await settle(panel);
  check(panel.offsetWidth > 200 && panel.querySelector('textarea').value === 'Unsent', 'rapid reopen lost draft');
  await click(openOutline);
  await until(() => find(closeOutline), 'outline opens');
  await settle(find(nav));
  await click('[data-pdf-panel=bookmarks]');
  marker('[data-pdf-panel=bookmarks]');
  await click(closeOutline);
  if (enabled) check(find(nav)?.inert, 'outline exit should be visible but not interactive');
  await click(openOutline);
  await until(() => find(nav) && !find(nav).inert, 'outline reopens');
  await settle(find(nav));
  check(find(nav) && !find(nav).inert, 'a cancelled close hid the new outline');
  await click('[data-pdf-panel=outline]');
  const subsection = '.pq-navigation-row[data-level="1"]';
  await until(() => find('.pq-outline-toggle') && find(subsection), 'nested outline');
  await click('.pq-outline-toggle');
  await until(() => !find(subsection), 'collapse subsection');
  const search = value => {
    const input = find('.pq-navigation-search input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  search('Context');
  await until(() => find(subsection), 'search inside folded section');
  search('');
  await until(() => !find(subsection), 'clear search restores folded state');
  await click('[data-pick-sections]');
  await until(() => find(subsection), 'select sections includes folded children');
  await click('[data-pick-sections]');
  await until(() => !find(subsection), 'cancel section selection restores folded state');
  await click(closeOutline);
  await until(() => !find(nav), 'outline unmount');
  const previous = root.dataset.animations;
  try {
    root.dataset.animations = 'off';
    await click(chat);
    await until(() => panel.inert, 'reduced motion close');
    check(panel.offsetWidth < 2 && transitions(panel).length === 0, 'disabled motion still animates');
    await click(chat);
    await until(() => !panel.inert && panel.querySelector('textarea'), 'reduced motion reopen');
    check(panel.offsetWidth > 200 && transitions(panel).length === 0, 'disabled motion opens immediately');
    await click(openOutline);
    await until(() => find(closeOutline), 'reduced motion outline');
    await until(() => find('.pq-outline-toggle[aria-expanded=false]'), 'folded outline survives closing panel');
    await click('.pq-outline-toggle');
    check(find(subsection), 'reveal subsection without motion');
    await click(closeOutline);
    check(!find(nav), 'reduced motion holds a hidden outline');
  } finally {
    if (previous === undefined) delete root.dataset.animations;
    else root.dataset.animations = previous;
  }
  const composer = panel.querySelector('.pq-assistant-composer textarea');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer, '');
  composer.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(160);
};
