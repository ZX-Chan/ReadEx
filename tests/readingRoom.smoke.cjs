// Runs via webContents in the same isolated, offline profile as buddyReader.
// No imports or privileged APIs inside this renderer function.
module.exports = async function exerciseReadingRoom(exerciseBuddyInteractions) {
  const el = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (check, label) => {
    const deadline = Date.now() + 10000;
    while (!check()) {
      if (Date.now() > deadline) throw new Error('Reading room timed out: ' + label);
      await wait(65);
    }
  };
  const click = async selector => {
    await until(() => el(selector) && !el(selector).disabled, selector);
    el(selector).click();
    await wait(45);
  };
  const key = async (key, extra = {}) => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }));
    await wait(60);
  };
  const stored = key => JSON.parse(localStorage.getItem('readex-' + key + '-v1'));
  const close = async () => {
    await key('Escape');
    await until(() => !el('dialog[open]'), 'close dialog');
  };
  const root = document.documentElement;
  const page = () => Number(el('input[name=pqPageJump]')?.value);
  const reply = el('.rx-recall-button');
  const answerId = reply.closest('[data-qa-message-id]').dataset.qaMessageId;
  await click('.rx-recall-button');
  await until(() => stored('recall')?.[0].messageId === answerId, 'save card');
  if (JSON.stringify(stored('recall')).includes('位置先验')) throw Error('Recall copied a chat message');

  await click('.rx-guide-trigger');
  await click('.rx-paper-tones [data-tint=ivory]');
  const level = el('[data-paper-level]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(level, '76');
  level.dispatchEvent(new Event('input', { bubbles: true }));
  const pdf = () => el('.paperquay-pdf-linked');
  const dimmed = () => pdf().dataset.tint === 'ivory' && pdf().style.getPropertyValue('--rx-paper-brightness') === '76%';
  await until(dimmed, 'tint and brightness');
  await click('[data-guide-mode=follow]');
  await close();
  await until(() => el('.rx-reading-guide[data-guide=follow]'), 'follow pointer');
  await key('l', { altKey: true, code: 'KeyL' });
  await until(() => el('.rx-reading-guide[data-guide=fixed]'), 'lock ruler');
  el('.rx-guide-trigger').focus();
  await key('o', { altKey: true, code: 'KeyO' });
  await until(() => pdf().dataset.tint === 'original' && !pdf().dataset.dimmed && el('.rx-reading-guide').hidden, 'peek at original');
  document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'o', code: 'KeyO', bubbles: true }));
  await until(() => dimmed() && !el('.rx-reading-guide').hidden, 'restore paper after peek');
  await click('.rx-guide-trigger');
  await click('.rx-guide-reset');
  await close();
  await until(() => !el('.rx-reading-guide') && el('.paperquay-pdf-linked')?.dataset.tint === 'original', 'restore original paper');

  const marked = page();
  const viewport = el('.pdf-annotation-scroll');
  const composer = () => el('.pq-assistant-composer textarea');
  const fillDraft = text => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(composer(), text);
    composer().dispatchEvent(new Event('input', { bubbles: true }));
  };
  const originalDraft = composer().value;
  const draft = 'Hold this question until I come back';
  fillDraft(draft);
  el('.rx-guide-trigger').focus();
  await key('i', { altKey: true, code: 'KeyI' });
  await until(() => el('[data-room-exit]') && !composer() && el('.rx-window-margins svg'), 'enter immersive reading');
  const fits = () => {
    const paper = viewport.querySelector('.page[data-page-number="' + marked + '"]');
    return paper && page() === marked && viewport.clientWidth > 0 &&
      viewport.clientWidth === viewport.scrollWidth && Math.abs(paper.offsetWidth - viewport.clientWidth) <= 1;
  };
  await until(fits, 'centered PDF fits');
  const centered = viewport.clientWidth;
  await click('[data-room-width]');
  await until(() => fits() && viewport.clientWidth > centered && !el('.rx-window-margins'), 'wide PDF fits');
  await click('[data-room-width]');
  await until(() => fits() && viewport.clientWidth === centered, 'restore centered page');
  // Fractional grid sizes can shrink the viewport by just one CSS pixel.
  const frame = viewport.closest('.pq-navigation-frame');
  frame.style.width = (frame.getBoundingClientRect().width - 1) + 'px';
  await until(() => fits() && viewport.clientWidth === centered - 1, 'one pixel narrower');
  frame.style.removeProperty('width');
  await until(() => fits() && viewport.clientWidth === centered, 'original pane width');
  await wait(330);
  const oldTop = viewport.scrollTop;
  const deltaY = oldTop > 65 ? -48 : 48;
  el('.rx-window-margins').dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY }));
  await until(() => Math.abs(viewport.scrollTop - oldTop - deltaY) < 1, 'scroll on page margins');
  viewport.scrollTop = oldTop;
  await click('.rx-rail-zoom button');
  await until(() => document.activeElement.matches('[data-pdf-zoom-menu] input'), 'zoom input');
  await key('Escape');
  await until(() => !el('[data-pdf-zoom-menu]') && el('[data-room-exit]'), 'close only the zoom menu');
  await key('f', { ctrlKey: true, code: 'KeyF' });
  await until(() => document.activeElement.matches('[data-pdf-find-bar] input'), 'PDF find');
  await key('Escape');
  await until(() => !el('[data-pdf-find-bar]') && el('[data-room-exit]'), 'close only PDF find');
  await click('[data-room-buddy]');
  await until(() => composer()?.value === draft && fits(), 'draft and page preserved in immersive reading');
  await click('[data-room-exit]');
  await until(() => !el('[data-room-exit]') && composer()?.value === draft && fits(), 'restore original layout and draft');
  fillDraft(originalDraft);

  el('.rx-guide-trigger').focus();
  await key('F1');
  await until(() => el('[data-command-id=lamp]') && el('[data-palette-scope=actions][aria-pressed=true]'), 'reader commands');
  if (el('[data-command-id=layout]') || el('[data-command-id=lock]') || !el('[data-command-id=immersive]')) {
    throw Error('Inapplicable or missing reading commands');
  }
  await click('[data-command-id=acronyms]');
  await until(() => el('[data-acronym=MRR]')?.innerText.includes('mean reciprocal rank'), 'source-based abbreviations');
  await close();
  if (composer()?.value !== originalDraft) throw Error('Abbreviation lookup edited the question');
  await key('F1');
  await click('[data-command-id=lamp]');
  await until(() => el('dialog.rx-guide-dialog') && !el('.rx-palette'), 'run a reading command');
  await close();
  const originalScene = root.dataset.scene;
  await key('F1');
  await click('[data-palette-scope=scenes]');
  await until(() => el('[data-command-id="scene:' + originalScene + '"][aria-selected=true]'), 'start on current scene');
  await key('ArrowDown');
  await until(() => root.dataset.scene !== originalScene, 'preview scene with keyboard');
  await close();
  await until(() => root.dataset.scene === originalScene && page() === marked, 'discard scene preview');

  await click('[data-slip-trigger]');
  await until(() => document.activeElement.matches('[data-slip-draft]'), 'focus reminder');
  const note = document.activeElement;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(note, 'Check the baseline');
  note.dispatchEvent(new Event('input', { bubbles: true }));
  await key('Enter', { ctrlKey: true });
  await until(() => stored('reading-desk')?.slips[0]?.thought === 'Check the baseline', 'save reminder');
  if (stored('reading-desk').slips[0].page !== marked) throw Error('Wrong reminder page');

  await key('w', { ctrlKey: true });
  await until(() => !el('input[name=pqPageJump]') && el('.rx-desk-link'), 'close reading tab');
  await click('[data-library-layout=shelf]');
  await until(() => all('.rx-jacket').length === 6, 'one book per paper');
  const book = all('[data-paper-row-id]').find(row => row.innerText.includes('Offline reading study'));
  await until(() => book.querySelector('[data-jacket-source="3"]') && book.querySelector('img')?.naturalWidth, 'show saved figure on the shelf');
  book.querySelector('.rx-jacket-edit').click();
  await click('[data-cover-choice=sakura]');
  await until(() => el('.rx-jacket-preview [data-jacket=sakura]'), 'preview landscape cover');
  await close();
  if (!book.querySelector('[data-jacket-source="3"]')) throw Error('Cancel changed the saved figure');
  book.querySelector('.rx-jacket-edit').click();
  await click('[data-cover-choice=auto]');
  await click('[data-save-jacket]');
  await until(() => !el('.rx-jacket-studio') && book.querySelector('[data-jacket=auto]'), 'restore automatic cover');
  book.click();
  await until(() => el('[data-read-later]')?.dataset.readLater === book.dataset.paperRowId, 'inspect book');
  await click('[data-read-later]');
  await click('[data-desk-undo]');
  if (stored('reading-desk').queue.length || stored('reading-desk').slips[0]?.page !== marked) {
    throw Error('Reading list undo lost an unrelated reminder');
  }
  await click('[data-read-later]');
  await click('[data-library-layout=list]');
  await until(() => !el('.rx-jacket') && el('[aria-current=true][data-paper-row-id]')?.dataset.paperRowId === book.dataset.paperRowId, 'keep selection');

  const search = el('.rx-library-search input');
  const doi = '10.5555/readex-no-result';
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, doi);
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await click('[data-add-missing]');
  await until(() => document.activeElement.matches('dialog input') && document.activeElement.value === doi, 'prefill identifier');
  await close();
  if (search.value !== doi) throw Error('Cancel cleared the search');
  await click('[data-clear-search]');
  await until(() => all('[data-paper-row-id]').length === 6, 'clear search');

  await click('[data-theme-gallery]');
  const before = localStorage.getItem('readex-appearance-v1');
  el('dialog [data-landscape=rain]').dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true }));
  await until(() => root.dataset.scene === 'rain', 'temporary preview');
  if (localStorage.getItem('readex-appearance-v1') !== before) throw Error('Preview was persisted');
  await close();
  await until(() => root.dataset.scene === 'pine', 'cancel preview');
  await click('[data-theme-gallery]');
  await click('dialog .rx-companion-options summary');
  await click('dialog [data-companion-choice=panda]');
  await until(() => el('.rx-desk-cat [data-companion=panda]'), 'pick the red panda');
  const friendName = el('dialog [data-companion-name]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(friendName, '栗子');
  friendName.dispatchEvent(new Event('input',{bubbles:true}));
  await until(() => el('.rx-desk-cat').textContent.includes('栗子'), 'keep a separate companion name');
  await click('dialog [data-scene-option=cat]');
  await until(() => !el('.rx-desk-cat'), 'hide companion');
  await click('dialog [data-scene-option=cat]');
  await click('dialog .rx-companion-options summary');
  await click('dialog .rx-desk-options summary');
  await click('dialog [data-scene-option=pair]');
  await click('dialog [data-mode=dark]');
  await until(() => root.dataset.scene === 'orbit', 'dark scene in pair');
  await click('dialog [data-mode=light]');
  await until(() => root.dataset.scene === 'pine', 'light scene in pair');
  await click('dialog [data-mode=clock]');
  await click('dialog [data-scene-option=daily]');
  const today = root.dataset.scene;
  const tomorrow = el('dialog [data-tomorrow]').dataset.tomorrow;
  await click('dialog [data-next-scene]');
  if (today === tomorrow || root.dataset.scene !== tomorrow) throw Error('Daily rotation did not advance');
  await click('dialog [data-edit-rotation]');
  await click('dialog [data-landscape=' + today + ']');
  if (stored('appearance').rotation.includes(today) || root.dataset.scene !== tomorrow) {
    throw Error('Editing the rotation changed today’s scene');
  }
  await click('dialog [data-all-scenes]');
  await click('dialog [data-edit-rotation]');
  await click('dialog [data-landscape=classic]');
  if (stored('appearance').daily || el('.rx-library-art') || el('.rx-desk-cat')) throw Error('Classic reset failed');
  await click('dialog [data-resume-scene]');
  if (!stored('appearance').daily || root.dataset.scene !== tomorrow) throw Error('Classic lost the rotation');
  await click('dialog [data-landscape=classic]');
  await click('dialog [data-open-scenery]');
  await until(() => el('.rx-window-picture'), 'load panorama');
  await key('ArrowRight');
  await until(() => el('[data-window-scene=coast]'), 'switch scene');
  if (!el('[data-sound=off]') || el('[data-stop-sound]')) throw Error('Scenery started audio without a gesture');
  await click('[data-play-sound]');
  await until(() => el('[data-sound=coast]'), 'start muted test sound');
  const slider = el('.rx-sound-level input');
  slider.focus();
  await key('ArrowLeft');
  if (!el('[data-window-scene=coast]')) throw Error('Volume slider changed scenery');
  await click('[data-postcard=rain]');
  await until(() => el('[data-sound=rain]'), 'crossfade to a new scene');
  for (const [scene, item] of [['whale', '.rx-jellyfish'], ['cloud', '.rx-letter-flight']]) {
    await click('[data-postcard=' + scene + ']');
    await until(() => el('[data-sound=' + scene + ']'), 'switch to ' + scene);
    await click('[data-play-moment]');
    await until(() => el(item), scene + ' detail');
  }
  await click('[data-postcard=coast]');
  const windowPaper = () => getComputedStyle(el('.rx-window-sheet')).backgroundColor;
  const beforeFlip = windowPaper();
  await click('[data-window-brightness]');
  await until(() => windowPaper() !== beforeFlip, 'independent day/night colors');
  await click('[data-play-moment]');
  await until(() => el('.rx-dolphin'), 'scene detail');
  if (root.dataset.scene !== 'classic') throw Error('Preview changed the app');
  await click('[data-apply-scenery]');
  await click('[data-window-break]');
  await until(() => stored('focus-clock')?.session?.phase === 'break', 'break');
  await close();
  if (root.dataset.scene !== 'coast' || localStorage.getItem('paperquay-theme-mode') !== 'clock') {
    throw Error('Choosing a scene should preserve the schedule');
  }
  await click('.rx-clock-button');
  await click('[data-clock-toggle]');
  await until(() => stored('focus-clock')?.session?.status === 'paused', 'pause break');
  await until(() => el('[data-sound=off]') && !el('[data-stop-sound]'), 'stop sound when the timer pauses');
  await click('[data-clock-toggle]');
  if (!el('[data-sound=off]')) throw Error('Timer resume restarted audio');
  await click('[data-clock-stop]');
  await close();

  await click('.rx-desk-link');
  await until(() => el('.rx-list-open')?.innerText.includes('Offline reading study'), 'queue lookup by ID');
  await click('[data-list-tab=slips]');
  await until(() => el('.rx-list-open')?.innerText.includes('Check the baseline'), 'locate reminder');
  await click('[data-list-tab=recall]');
  await until(() => el('.rx-recall-page h3')?.textContent.includes('位置先验'), 'question without answer');
  if (el('.rx-recall-answer')) throw Error('The answer was visible too early');
  await key(' ');
  await until(() => el('.rx-recall-answer')?.textContent.includes('召回率'), 'flip card');
  await key('2');
  await until(() => stored('recall')[0].stage === 1 && !el('[data-flip]'), 'schedule review');
  await click('.rx-recall .rx-desk-footer button:first-child');
  await until(() => stored('recall')[0].stage === 0, 'undo grade');
  await click('[data-locate-recall]');
  await until(() => el('.pq-qa-spotlight')?.dataset.qaMessageId === answerId, 'restore original chat and reply');
  await until(() => el('.pq-reading-meter')?.textContent.includes('tokens'), 'reloaded PDF');
  await until(() => page() === 2, 'original question page');
  await wait(420);
  if (page() !== 2) throw Error('Position restoration overrode the question page');

  // Build a local postcard from an actual PDF.js text selection. No download
  // and no access to the real system clipboard in the automated suite.
  const phrase = () => all('.page[data-page-number="2"] .textLayer span')
    .find(span => !span.childElementCount && span.textContent.includes('The score combines'));
  await until(phrase, 'selectable text on page two');
  const term = all('.page[data-page-number="2"] .textLayer span')
    .find(span => !span.childElementCount && span.textContent.includes('MRR'));
  const start = term.textContent.indexOf('MRR');
  const acronym = document.createRange();
  acronym.setStart(term.firstChild, start);
  acronym.setEnd(term.firstChild, start + 3);
  getSelection().removeAllRanges();
  getSelection().addRange(acronym);
  await until(() => el('[data-inline-acronym]')?.textContent.includes('mean reciprocal rank'), 'inline MRR definition');
  await click('[data-inline-acronym]');
  await until(() => !el('[data-inline-acronym]') && page() === 1 && el('[data-pdf-back]'), 'jump to MRR definition');
  await click('[data-pdf-back]');
  await until(() => page() === 2 && phrase() && !CSS.highlights.has('readex-pinned'), 'return after MRR lookup');
  const range = document.createRange();
  range.selectNodeContents(phrase());
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  phrase().dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  await until(() => el('[data-more-selection]') && !el('[data-inline-acronym]'), 'new selection after acronym jump');
  await click('[data-more-selection]');
  await click('[data-create-postcard]');
  const preview = () => el('[data-postcard-preview]:not([hidden])');
  await until(preview, 'printable quote');
  if (preview().width !== 1200 || !el('#rx-postcard-excerpt').value.includes('The score combines')) {
    throw Error('Quote preview does not match the selected text');
  }
  const initial = preview().toDataURL();
  await click('[data-card-art=rain]');
  await until(() => preview() && preview().toDataURL() !== initial, 'change postcard art');
  const paper = () => preview()?.getContext('2d')?.getImageData(8, 450, 1, 1).data[0];
  const initialPaper = paper();
  await click('[data-postcard-night]');
  await until(() => preview() && Math.abs(paper() - initialPaper) > 80, 'postcard paper follows day or night');
  if (root.dataset.scene !== 'coast') throw Error('Postcard edits changed the app');
  const handNote = '留给明天再读';
  const reflection = el('#rx-postcard-note');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(reflection, handNote);
  reflection.dispatchEvent(new Event('input', {bubbles:true}));
  // A cancelled PNG download must not mark the editable draft as saved.
  let downloadRequested = false;
  const cancelDownload = event => {
    if (event.target instanceof HTMLAnchorElement && event.target.download.endsWith('.png')) {
      downloadRequested = true;
      event.preventDefault();
    }
  };
  document.addEventListener('click', cancelDownload, true);
  try {
    await click('[data-postcard-save]');
    await until(() => downloadRequested && !reflection.readOnly, 'cancel the image export');
  } finally {
    document.removeEventListener('click', cancelDownload, true);
  }
  await key('Escape');
  await until(() => el('[data-card-confirm]'), 'keep a handwritten thought before closing');
  await key('Escape');
  await until(() => !el('[data-card-confirm]') && el('#rx-postcard-note')?.value === handNote, 'resume editing');
  await click('[data-postcard-keep]');
  await until(() => el('[data-postcard-keep][data-kept=true]'), 'commit postcard to local album');
  const savedCardImage = preview().toDataURL();
  await close();

  await key('w', { ctrlKey: true });
  await until(() => !el('input[name=pqPageJump]') && el('.rx-desk-link'), 'close paper after postcard');
  await click('.rx-desk-link');
  await click('[data-list-tab=album]');
  await click('[data-album-delete]');
  await click('[data-album-undo]');
  await click('[data-album-draw]');
  await until(preview, 'restore card from album');
  if (el('#rx-postcard-note').value !== handNote || preview().toDataURL() !== savedCardImage) {
    throw Error('Postcard lost its text, attribution or artwork');
  }
  await key('Escape');
  await until(() => el('[data-album-entry]') && !preview(), 'back to album');
  await close();
  await key('T', { ctrlKey: true, shiftKey: true, code: 'KeyT' });
  await until(() => page() === 2 && el('.pq-reading-meter')?.textContent.includes('tokens'), 'reopen at saved page');

  if (!el('[data-buddy-scope=auto]')) {
    await click('[data-buddy-scope]');
    await click('[data-scope-choice=auto]');
  }
  await until(phrase, 'reopened text layer');
  el('.rx-guide-trigger').focus();
  await key('r', { altKey: true, code: 'KeyR' });
  await until(() => el('.rx-reading-guide[data-guide=follow]'), 'guide for quote');
  const bounds = phrase().getBoundingClientRect();
  phrase().dispatchEvent(new PointerEvent('pointermove', {
    pointerType: 'mouse', bubbles: true, clientX: bounds.left + 9, clientY: bounds.top + bounds.height / 2,
  }));
  await until(() => Array.from(CSS.highlights.get('readex-guide') ?? [], range => range.toString())
    .join('').replace(/\s/g, '') === 'Thescorecombineslexicalrelevanceandapositionprior.', 'precise guide underline');
  await click('[data-guide-only]');
  await until(() => !CSS.highlights.has('readex-guide'), 'clear guide underline');
  await until(() => el('[data-buddy-scope=attachments]') && el('.pq-assistant-composer textarea').value, 'draft using only this quote');
  await click('.pq-attachment-preview');
  if (el('.pq-attachment-body').innerText.trim() !== 'The score combines lexical relevance and a position prior.') {
    throw Error('The guide quote included neighbouring text');
  }
  await click('.pq-attachment-dialog header button');
  await click('.pq-attachment-remove');
  await until(() => el('[data-buddy-scope=auto]'), 'remove quote to resume following');

  // Mark two separate physical pages, then select the exact saved originals.
  const markQuote = async (selector, text, pageNumber) => {
    const span = () => all('.page[data-page-number="' + pageNumber + '"] .textLayer span')
      .find(node => !node.childElementCount && node.textContent.includes(text));
    await until(span, 'text to mark on p.' + pageNumber);
    const selection = document.createRange();
    selection.selectNodeContents(span());
    getSelection().removeAllRanges();
    getSelection().addRange(selection);
    await click(selector);
    await until(() => el('.page[data-page-number="' + pageNumber + '"] [data-mark-segment]') &&
      !el('[data-more-selection]') && !getSelection().toString(), 'save mark and release range');
  };
  await markQuote('button[aria-label^="高亮："]', 'The score combines', 2);
  const markButton = '.page[data-page-number="2"] [data-mark-segment] button';
  const markId = el(markButton).closest('[data-mark-segment]').dataset.markSegment;
  await click(markButton);
  await click('[data-annotation-edit]');
  const shortNote = el('[data-annotation-editor] textarea');
  const localThought = '个人短注 3149';
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(shortNote, localThought);
  shortNote.dispatchEvent(new Event('input', {bubbles:true}));
  await key('Escape', {isComposing:true});
  if (!el('[data-annotation-editor] textarea')) throw Error('IME dismissed the annotation');
  await click('[data-recolor=underline]');
  await click('[data-recolor="#22c55e"]');
  const navState = () => el('button[aria-label^="阅读导航"]')?.getAttribute('aria-expanded');
  const expanded = navState();
  await key('Escape');
  await until(() => !el('[data-annotation-editor]'), 'save annotation with Escape');
  if (navState() !== expanded) throw Error('Escape should close the editor without changing PDF navigation');
  await click(markButton);
  await until(() => el('[data-annotation-preview]')?.textContent.includes(localThought), 'retain note when changing pen');
  await click('[data-annotation-delete]');
  await until(() => !el(markButton), 'remove ink');
  await click('[data-annotation-undo]');
  await click(markButton);
  if (!el('[data-recolor="#22c55e"][aria-pressed=true]') ||
      !el('[data-annotation-preview]')?.textContent.includes(localThought) ||
      el(markButton).closest('[data-mark-segment]').dataset.markSegment !== markId) throw Error('Undo must restore the same annotation');
  await click('[data-annotation-close]');
  const jump = el('input[name=pqPageJump]');
  jump.value = '4';
  jump.form.requestSubmit();
  // The jump input already contains "4" while smooth scrolling is still on
  // page two. Wait for the new tab's actual paper before selecting text.
  const activeView = el('.pdf-annotation-scroll');
  const fourth = activeView.querySelector('.page[data-page-number="4"]');
  await until(() => page() === 4 && Math.abs(fourth.getBoundingClientRect().top -
    activeView.getBoundingClientRect().top) < 1.5, 'next marked page in view');
  await markQuote('button[title="下划线标记"]', 'Removing the position prior', 4);
  const exportTop = activeView.scrollTop;
  await click('[data-export-pdf]');
  await until(() => el('.rx-pdf-export [data-export-underlines]'), 'export both mark types');
  await click('[data-export-copy]');
  await until(() => el('[data-export-done]') || el('.rx-pdf-export [role=alert]'), 'export a marked PDF');
  if (!el('[data-export-done]')) throw Error(el('.rx-pdf-export').innerText);
  await click('[data-export-done]');
  if (page() !== 4 || Math.abs(activeView.scrollTop - exportTop) > 1) {
    throw Error('Export changed the reading position');
  }
  const pickAction = '[data-composer-action="highlights"]';
  if (!el(pickAction)) await click('.pq-assistant-composer button[aria-label="更多操作"]');
  await click(pickAction);
  await click('[data-pen-edit]');
  await click('[data-pen-examples]');
  await click('[data-pen-save]');
  await click('[data-pen-filter=underline]');
  if (all('[data-mark-page]').length !== 1 || el('[data-mark-page]')?.dataset.markPage !== '4' ||
      !el('.rx-clip-meta')?.textContent.includes('回头再读')) throw Error('Wrong pen or custom name');
  await click('[data-pen-filter=all]');
  await click('[data-mark-page="2"]');
  await click('[data-mark-page="4"]');
  await click('[data-picked-only]');
  if (all('[data-mark-page]:checked').length !== 2 || !el('.rx-highlight-picker footer').textContent.includes('tokens')) {
    throw Error('Missing highlights or quote estimate');
  }
  const pendingQuestion = composer().value;
  await click('[data-add-highlights]');
  await until(() => composer()?.value === pendingQuestion && el('[data-buddy-scope=attachments]') &&
    all('.pq-attachment-preview').length === 2, 'attach both highlights and preserve draft');
  const labels = all('.pq-attachment-preview').map(b => b.title).join(' ');
  if (!labels.includes('第 2 页') || !labels.includes('第 4 页')) throw Error('Mark pages lost');
  await exerciseBuddyInteractions();

  await key('w', { ctrlKey: true });
  await until(() => !el('input[name=pqPageJump]') && el('.rx-desk-link'), 'back to library');

  await click('[data-paper-row-id=needs-file]');
  await click('[data-attach-pdf]');
  await until(() => el('.rx-attach img')?.naturalHeight > 0 || el('.rx-attach [role=alert]'), 'render PDF preview');
  if (!el('.rx-attach input[type=checkbox]')) {
    throw Error('Missing DOI warning in preview: ' + el('.rx-attach').innerText);
  }
  if (!el('[data-confirm-attach]').disabled) throw Error('Expected an explicit identifier check');
  await click('.rx-attach-page');
  await until(() => el('.rx-attach-body[data-large]'), 'zoom in on title page');
  await click('.rx-attach input[type=checkbox]');
  await click('[data-confirm-attach]');
  await until(() => !el('.rx-attach') && !el('[data-attach-pdf]') &&
    el('.pq-inspector-actions .pq-hero-cta')?.innerText.includes('打开阅读'), 'paper is readable');

  // Keep all selection targets while mounting only nearby cells and jackets.
  const field = el('.rx-library-search input');
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'readex-large-fixture');
  field.dispatchEvent(new Event('input', { bubbles: true }));
  const rows = () => all('[data-paper-row-id]');
  await key('ArrowUp');
  const pager = () => el('.rx-paper-pager select');
  await until(() => pager()?.value === '2' && rows().length === 205 && rows().at(-1)?.dataset.paperRowId === 'fixture-1204', 'last page from search');
  const checkTabStops = () => {
    const tabbable = rows().filter(row => row.tabIndex === 0 ||
      Array.from(row.querySelectorAll('button,select')).some(item => item.tabIndex === 0));
    if (tabbable.length !== 1 || !tabbable[0].matches('[aria-current=true]')) throw Error('Too many paper Tab stops');
  };
  await until(() => document.activeElement === rows().at(-1), 'enter pending search results');
  checkTabStops();
  await key('Escape');
  if (document.activeElement !== field || field.value !== 'readex-large-fixture') throw Error('Lost search while navigating');
  await key('ArrowDown');
  await until(() => pager()?.value === '0' && document.activeElement === rows()[0], 'focus first match');
  await until(() => rows().length === 500 && all('[data-row-placeholder]').length > 200, 'large library');
  await key('End');
  await key('PageDown');
  await until(() => pager()?.value === '1' && document.activeElement.dataset.paperRowId === 'fixture-500', 'cross page boundary');
  await key('PageUp');
  await until(() => pager()?.value === '0' && document.activeElement.dataset.paperRowId === 'fixture-499', 'return to previous page');
  await key('Home');
  await key('PageDown');
  await until(() => rows().indexOf(document.activeElement) > 0, 'jump a viewport');
  await key('End');
  await until(() => document.activeElement === rows().at(-1), 'jump to final result');
  await key('ArrowUp', { shiftKey: true });
  await key('ArrowUp', { shiftKey: true });
  await until(() => all('[data-paper-row-id][data-selected]').length === 3, 'extend keyboard range');
  await key('ArrowDown', { shiftKey: true });
  await until(() => all('[data-paper-row-id][data-selected]').length === 2, 'contract keyboard range');
  await key('Escape');
  await key('Home');
  await until(() => document.activeElement === rows()[0], 'return to first paper');
  const jumpToEnd = async (shelf) => {
    const last = rows().at(-1);
    const scroller = last.closest('[data-wheel-scroll-target]');
    scroller.scrollTop = scroller.scrollHeight;
    await until(() => !last.hasAttribute('data-row-placeholder') &&
      (!shelf || last.querySelector('.rx-jacket')), 'render last paper');
    await wait(200);
    const rect = last.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    if (rect.top < view.top - 1 || rect.bottom > view.bottom + 1) {
      throw Error('Last paper slipped outside viewport ' + JSON.stringify({
        shelf, page: pager()?.value, view: [view.top, view.bottom], row: [rect.top, rect.bottom],
        top: scroller.scrollTop, remaining: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight,
        mounted: rows().filter(row => !row.hasAttribute('data-row-placeholder')).length,
      }));
    }
  };
  await jumpToEnd(false);
  await click('[data-library-layout=shelf]');
  checkTabStops();
  await click('.rx-jacket-select');
  await jumpToEnd(true);
  rows().at(-1).querySelector('.rx-jacket-select').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  await until(() => all('[data-paper-row-id][data-selected]').length === 500, 'select across unmounted covers');
  rows().at(-1).focus();
  await key('Escape');
  await until(() => !el('[data-paper-row-id][data-selected]'), 'clear full range');
  await click('[data-page-next]');
  await click('[data-page-next]');
  await until(() => pager()?.value === '2' && rows().length === 205, 'shelf last page');
  await key('a', { ctrlKey: true });
  await until(() => all('[data-paper-row-id][data-selected]').length === 205, 'select current page only');
  await click('[data-page-prev]');
  await until(() => el('[data-off-page]')?.dataset.offPage === '205' && !el('[data-paper-row-id][data-selected]'), 'show off-page selections');
  await click('[data-tour="paper-list"] .rx-batch-button');
  await until(() => el('.rx-batch-preview')?.innerText.includes('共 205 篇'), 'batch preserves off-page selection');
  if (!el('.rx-batch-dialog .primary').disabled) throw Error('Cannot generate summaries without PDFs');
  await click('.rx-batch-type button:last-child');
  await click('.rx-batch-scopes button:last-child');
  await until(() => el('.rx-batch-preview')?.innerText.includes('将处理 1205 篇'), 'all metadata beyond page cap');
  await click('.rx-batch-dialog header button');
  await key('Escape');
  await until(() => !el('[data-off-page]'), 'clear all pages');

  await key('k', { ctrlKey: true, code: 'KeyK' });
  const palette = '#rx-palette-results';
  await until(() => el(palette) && el(palette).getAttribute('aria-busy') === 'false' &&
    document.activeElement.matches('input[aria-controls=rx-palette-results]'), 'command search');
  const option = () => document.activeElement.getAttribute('aria-activedescendant');
  const firstOption = option();
  for (const value of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) {
    await key(value, { isComposing: true });
    if (!firstOption || option() !== firstOption) throw Error('Command palette captured IME input');
  }
  const enterText = (input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  enterText(document.activeElement, '10.5555/demo.1205');
  await until(() => el(palette)?.innerText.includes('1205'), 'search catalog by DOI');
  await key('Enter');
  await until(() => !el(palette) && pager()?.value === '2' &&
    el('[aria-current=true][data-paper-row-id]')?.dataset.paperRowId === 'fixture-1204',
    'command search reveals a catalog record without a PDF');
  await click('[data-page-prev]');
  await until(() => pager()?.value === '1', 'leave the catalog result page');
  const find = async number => {
    field.focus();
    enterText(field, 'hey');
    await key('Enter');
    await until(() => document.activeElement.matches('[data-library-hey] input'), 'focus hey');
    enterText(document.activeElement, 'readex-large-fixture ' + number);
    await until(() => el('[data-hey-local]')?.innerText.includes(number), 'local result ' + number);
    await click('[data-hey-local]');
  };
  await find(1205);
  const active = () => el('[data-paper-row-id][aria-current=true]');
  await until(() => pager()?.value === '2' && active()?.dataset.paperRowId === 'fixture-1204', 'locate across pages');
  await click('button[aria-label="筛选"]');
  const favorite = () => all('.pq-model-menu button').find(button => button.innerText.trim() === '收藏');
  await until(favorite, 'favorite filter');
  favorite().click();
  await until(() => rows().length === 1, 'filter to last paper');
  await key('Escape');
  active().focus();
  await key('a', { ctrlKey: true });
  await find(1192);
  await until(() => el('dialog.rx-paper-peek')?.innerText.includes('1192'), 'peek outside filters');
  await close();
  if (rows().length !== 1 || active()?.dataset.paperRowId !== 'fixture-1204' || !active()?.hasAttribute('data-selected')) {
    throw Error('Peek changed the filtered selection');
  }
  field.focus();
  enterText(field, 'hey https://doi.org/10.5555/demo.1205');
  await key('Enter');
  await until(() => el('[data-library-hey]')?.innerText.includes('未调用模型') &&
    el('[data-library-hey]')?.innerText.includes('fixture 1205'), 'offline identifier lookup');
  await key('Escape');
};
