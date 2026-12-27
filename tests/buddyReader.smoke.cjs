// Run npm run build, then npm run test:reader. Requires a graphical desktop.
// Use the packaged frontend, actual IPC preload, isolated backend, and a fake model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'index.html');
const temp = path.resolve(os.tmpdir());

if (!process.versions.electron) {
  assert.ok(fs.existsSync(dist), 'Build the frontend with npm run build first.');
  const profile = fs.mkdtempSync(path.join(temp, 'readex-reader-'));
  try {
    const env = { ...process.env, READEX_SMOKE_PROFILE: profile };
    delete env.ELECTRON_RUN_AS_NODE;
    const run = spawnSync(require('electron'), [__filename], {
      stdio: 'inherit', env, windowsHide: true, timeout: 90000,
    });
    if (run.error) throw run.error;
    process.exitCode = run.status ?? 1;
  } finally {
    // Wait for Chromium to release its file locks before removing this test's profile.
    assert.equal(path.dirname(path.resolve(profile)), temp);
    assert.match(path.basename(profile), /^readex-reader-[a-z0-9]{6}$/i);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
} else {
  const { app, BrowserWindow, session, ipcMain } = require('electron');
  const protocol = require('../electron/localPdfProtocol.cjs');
  const profile = process.env.READEX_SMOKE_PROFILE;
  assert.equal(path.dirname(profile), temp);
  assert.match(path.basename(profile), /^readex-reader-[a-z0-9]{6}$/i);
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('lang', 'zh-CN');
  app.on('window-all-closed', () => {});
  protocol.registerLocalPdfProtocolScheme();

  const requests = [];
  const unexpected = [];
  let backend;
  let window;
  app.whenReady().then(async () => {
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] }, (_details, done) => done({ cancel: true }),
    );
    global.fetch = async () => { throw new Error('Offline reader test'); };
    protocol.registerLocalPdfProtocol();
    const folder = path.join(profile, 'PaperQuay', '.settings');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'paperquay.config.json'), JSON.stringify({
      version: 1,
      settings: { uiLanguage: 'zh-CN', qaActivePresetId: 'mock', autoTranslateSelection: false, autoTranslateTitle: false },
      secrets: { qaModelPresets: [{
        id: 'mock', label: 'Offline', model: 'mock', apiMode: 'chat-completions',
        baseUrl: 'https://example.invalid/v1', apiKey: 'not-a-key',
      }] },
    }));
    backend = require('../electron/backend.cjs').createBackend({ app });
    const file = path.join(profile, 'paper.pdf');
    await printSample(BrowserWindow, file);
    let venueChecks = 0;
    for (const [title,publication,doi] of [
      ['Conference sample A','FSE','10.1145/1234567'],
      ['Conference sample B','Fast Software Encryption'],
      ['Anthology long paper','Proceedings of the conference - Association for Computational Linguistics. Meeting','10.18653/v1/2025.acl-long.1234'],
      ['Anthology short paper','Proceedings of the conference - Association for Computational Linguistics. Meeting','10.18653/v1/2025.acl-short.22'],
    ]) {
      const sample = path.join(profile,title + '.pdf');
      fs.writeFileSync(sample, Buffer.concat([fs.readFileSync(file), Buffer.from('\n%' + title)]));
      const [sampleImport] = await backend.invoke('library_import_pdfs', {request: {
        paths:[sample], importMode:'keep', metadata:{[sample]:{title,publication}},
      }});
      // Simulate a legacy record without starting automatic reference fetching.
      if (doi) await backend.invoke('library_update_paper', {request:{paperId:sampleImport.paper.id,doi}});
    }
    const [result] = await backend.invoke('library_import_pdfs', { request: {
      paths: [file], importMode: 'keep', metadata: { [file]: { title: 'Offline reading study', publication:'Example Symposium' } },
    } });
    assert.ok(result.paper, result.message);
    ipcMain.handle('paperquay:invoke', (event, command, args) => {
      if (command === 'lookup_literature_metadata' && args.request.venueByDoiOnly) {
        assert.equal(args.request.doi,'10.1145/1234567');
        venueChecks++;
        return { title:args.request.title, publication:'ACM International Conference on the Foundations of Software Engineering (FSE)',
          source:'crossref', doi:args.request.doi, kind:'published', authors:[],
          registeredVenue:{container:'Proceedings of the ACM on Software Engineering',issue:'FSE'},
          match:{doi:true, title:'exact', author:null} };
      }
      if (command === 'lookup_literature_metadata') return {
        title:'Offline reading study', publication:'arXiv', kind:'preprint', reviewReason:'venue',
        source:'datacite', doi:'10.48550/arxiv.2501.00001', authors:['Mock Author'], year:'2025',
        url:'https://example.invalid/public', abstractText:'Not selected',
      };
      if (command === 'ask_document_openai_compatible_stream') {
        requests.push(args.options);
        const focused = requests.length === 3;
        // Deliberately deliver the last events AFTER the IPC request resolves.
        const send = (kind, extra) => event.sender.send('paperquay:event', 'paperquay://qa-stream', {
          kind, requestId: args.requestId, ...extra,
        });
        setTimeout(() => {
          send('delta', { text: focused
            ? '错页。[[p.3|The score combines lexical relevance]]\n\n缺失。[[p.1|The recall is exactly 94 percent]]\n\n召回率降低。'
            : '召回率降低。' });
          send('delta', { text: '[[p.4|Removing the position prior decreases recall]]' });
          send('usage', { usage: { input: 567, output: 123 } });
          send('done');
        }, 60);
        return;
      }
      if (/openai_compatible|translate|fetch_|sync_|update_check|resolve_venues|zotero|metadata|proxy|open_url|shell/.test(command)) {
        if (command.includes('openai_compatible')) unexpected.push(command);
        return null;
      }
      return backend.invoke(command, args ?? {}, event);
    });
    window = new BrowserWindow({
      show: false, frame: false, width: 1440, height: 910,
      webPreferences: {
        preload: path.join(root, 'electron', 'preload.cjs'),
        contextIsolation: true, sandbox: true, backgroundThrottling: false,
      },
    });
    await window.loadFile(dist);
    // Keep the hidden renderer painting. The last frame can race window shutdown.
    const redraw = setInterval(() => void window.webContents.capturePage().catch(() => {}), 180);
    try {
      await exerciseLibrary(window.webContents);
      assert.equal(venueChecks, 1);
      const original = (await backend.invoke('library_list_papers',{request:{}})).find(p => p.title === 'Conference sample A');
      assert.equal(original.publication,'FSE', 'display confirmation must not silently rewrite a library record');
      const { preview, comparison, focused, displacement } = await window.webContents.executeJavaScript('(' + exerciseReader.toString() + ')()', true);
      const updated = (await backend.invoke('library_list_papers', {request:{}})).find((p) => p.id === result.paper.id);
      assert.equal(updated.doi, '10.48550/arxiv.2501.00001');
      assert.equal(updated.publication, 'Example Symposium');
      assert.equal(updated.abstractText, null);
      assert.equal(updated.authors.length, 0);
      assert.deepEqual(unexpected, []);
      assert.equal(requests.length, 3, 'Only the three explicit sends may use a model');
      assert.equal(requests[0].documentText, preview);
      assert.equal(requests[1].documentText, comparison);
      assert.equal(requests[1].messages.length, 1, 'No unrelated conversation was sent with the sections');
      assert.equal(requests[2].documentText, focused);
      assert.equal(requests[2].messages.length, 1, 'No chat history is sent with a focused passage');
      assert.equal(focused.match(/^# Page /gm)?.length, 1);
      assert.ok(requests[2].customSystemPrompt.length < requests[0].customSystemPrompt.length);
      assert.match(comparison, /The score combines/);
      assert.match(comparison, /Removing the position prior/);
      assert.doesNotMatch(comparison, /# Page [13]\b|Introduction|Training/);
      const notes = await backend.invoke('notes_list', { request: {} });
      assert.equal(notes.length, 1);
      assert.equal(notes[0].pdfLocation.pageNumber, 2);
      assert.deepEqual(notes[0].anchors.map(anchor => anchor.pdfLocation.pageNumber), [2, 4, 2, 4, 4]);
      assert.equal(notes[0].aiChatMessageIds.length, 2);
      assert.doesNotMatch(notes[0].content, /\[\[p\./);
      assert.match(preview, /# Page 2\b/);
      assert.match(preview, /# Page 4\b/);
      assert.doesNotMatch(preview, /# Page [13]\b/);
      assert.ok(displacement < 4, 'Reading position changed by ' + displacement + 'px');
      console.log('PASS: / + hey, separate FSE filters, ACL long/short grades and evidence, selective metadata save, local lookup, reference preview and crop, offline PDF, three matching previews, delayed usage, exact quotes, return, note append + anchors, outline, comparison, bookmarks and one-passage mode.');
    } finally {
      clearInterval(redraw);
    }
  }).catch(error => {
    console.error(error);
    process.exitCode = 1;
  }).finally(() => {
    window?.destroy();
    backend?.close();
    app.exit(process.exitCode ?? 0);
  });
}

async function printSample(BrowserWindow, file) {
  const pages = [
    '1 Introduction\nThis study compares approaches to document search. See Figure 1.',
    '2 Method\n2.1 Context\nThe score combines lexical relevance and a position prior.',
    '3 Training\nThe training split contains six collections.\nFigure 1. Trends across the training collections.',
    '4 Ablation\nRemoving the position prior decreases recall from 81 percent to 69 percent.',
  ];
  const html = '<style>@page{size:A4} section{break-after:page;padding:70px;font:17px/1.7 serif}</style>' +
    pages.map(body => '<section>' + body.replaceAll('\n', '<br>') + '</section>').join('');
  const maker = new BrowserWindow({ show: false });
  await maker.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  fs.writeFileSync(file, await maker.webContents.printToPDF({ preferCSSPageSize: true }));
  maker.destroy();
}

// A real keypress includes a printable char event. Only the shortcut should
// consume "/", and a bare "hey" opens an empty composer without any request.
async function exerciseLibrary(contents) {
  const evaluate = source => contents.executeJavaScript(source, true);
  const until = async source => {
    const deadline = Date.now() + 12000;
    while (!await evaluate(source)) {
      if (Date.now() > deadline) throw new Error('Library assertion failed: ' + source);
      await new Promise(resolve => setTimeout(resolve, 80));
    }
  };
  const press = async (code, char) => {
    contents.sendInputEvent({ type: 'keyDown', keyCode: code });
    if (char) contents.sendInputEvent({ type: 'char', keyCode: char });
    contents.sendInputEvent({ type: 'keyUp', keyCode: code });
    await new Promise(resolve => setTimeout(resolve, 45));
  };
  const input = 'document.querySelector(\'input[aria-keyshortcuts="/"]\')';
  await until('!!document.querySelector("[data-paper-row-id]")');
  await press('/', '/');
  await until('document.activeElement === ' + input);
  assert.equal(await evaluate(input + '.value'), '');
  for (const c of 'heywood') await press(c.toUpperCase(), c);
  await until(input + '.value === "heywood" && !document.querySelector("[data-hey-submit]")');
  await press('Escape');
  await until(input + '.value === ""');
  for (const c of 'hey') await press(c.toUpperCase(), c);
  await until(input + '.value === "hey" && !!document.querySelector("[data-hey-submit]")');
  await press('Enter', '\r');
  await until('document.activeElement.matches("[data-library-hey] input")');
  assert.equal(await evaluate('document.activeElement.value'), '');
  for (const c of 'offlin') await press(c.toUpperCase(), c);
  await until('!!document.querySelector("[data-hey-local]")');
  await press('Down');
  await until('document.querySelector("[data-hey-local]").getAttribute("aria-selected") === "true"');
  await press('Escape');
  await until('document.querySelector("[data-hey-local]")?.getAttribute("aria-selected") === "false"');
  await press('Escape');
  await until('!document.querySelector("[data-library-hey]")');
  // Both conferences should be independently selectable even though each is
  // called FSE. Selection in the inspector follows the visible results.
  const choose = async (selector, label) => {
    const find = 'Array.from(document.querySelectorAll(' + JSON.stringify(selector) + ')).find(b=>b.innerText.includes(' + JSON.stringify(label) + '))';
    await until('!!' + find);
    await evaluate(find + '.click()');
  };
  await choose('button','筛选');
  await choose('.pq-model-menu button','FSE · 密码学');
  await until('document.querySelectorAll("[data-paper-row-id]").length===1 && document.querySelector(".pq-paper-inspector")?.innerText.includes("FSE · 密码学")');
  await choose('.pq-model-menu button','FSE · 软件工程');
  await until('document.querySelectorAll("[data-paper-row-id]").length===2');
  await choose('.pq-model-menu button','重置');
  await press('Escape');
  await until('document.querySelectorAll("[data-paper-row-id]").length===5 && !document.querySelector(".pq-model-menu")');
  await choose('[data-paper-row-id]','Anthology long paper');
  const inspector = 'document.querySelector(".pq-paper-inspector")';
  await until(inspector + '?.innerText.includes("Anthology long paper")');
  assert.match(await evaluate(inspector + '.innerText'),/CCF\s*A/);
  assert.match(await evaluate(inspector + '.innerText'),/ICORE\s*A\*/);
  await evaluate('document.querySelector("[data-venue-proof] summary").click()');
  await until('document.querySelector("[data-venue-proof][open]")?.innerText.includes("2025.acl-long.1234")');
  await choose('[data-paper-row-id]','Anthology short paper');
  await until(inspector + '?.innerText.includes("ACL · 短文")');
  assert.doesNotMatch(await evaluate(inspector + '.innerText'),/CCF\s*A|ICORE\s*A/);
  assert.equal(await evaluate('!!document.querySelector("[data-venue-proof][open]")'), false);
  await choose('[data-paper-row-id]','Conference sample A');
  await until('!!document.querySelector("[data-venue-proof] summary")');
  await evaluate('document.querySelector("[data-venue-proof] summary").click()');
  await until('document.querySelector("[data-venue-proof][open]")?.innerText.includes("Proceedings of the ACM on Software Engineering")');
  assert.equal(await evaluate('document.querySelector("[data-venue-proof] strong").innerText'),'FSE');
  await choose('[data-paper-row-id]','Offline reading study');
  await until('document.querySelector(".pq-paper-inspector")?.innerText.includes("Offline reading study")');
  await evaluate('document.querySelector("[data-review-metadata]").click()');
  await until('!!document.querySelector(".pq-meta-row[data-field=doi]")');
  assert.equal(await evaluate('document.querySelectorAll(".pq-meta-row :checked").length'),0);
  await evaluate('document.querySelector(".pq-meta-row[data-field=doi] input").click()');
  await until('document.querySelector(".pq-metadata-review .pq-button-primary")?.disabled===false');
  await evaluate('document.querySelector(".pq-metadata-review .pq-button-primary").click()');
  await until('!document.querySelector(".pq-metadata-review")');
}

// Runs inside the isolated renderer. Interact with the public DOM, not React internals.
async function exerciseReader() {
  const el = selector => document.querySelector(selector);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (predicate, name) => {
    const deadline = Date.now() + 15000;
    while (!predicate()) {
      if (Date.now() > deadline) throw new Error('Timed out waiting for ' + name);
      await wait(100);
    }
  };
  const click = async selector => {
    await until(() => el(selector) && !el(selector).disabled, selector);
    el(selector).click();
  };
  const pageTwo = () => el('.page[data-page-number="2"]');
  const position = () => pageTwo()?.getBoundingClientRect().top;
  await until(() => el('[data-paper-row-id]'), 'library');
  const sample = [...document.querySelectorAll('[data-paper-row-id]')].find((item) => item.innerText.includes('Offline reading study'));
  sample.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await until(() => el('.pq-reading-meter')?.textContent.includes('tokens'), 'local index');
  await click('button[title="下一页"]');
  await until(() => pageTwo() && el('.pq-scope-page')?.textContent.includes('2'), 'page 2 focus');
  await wait(550);
  pageTwo().parentElement.parentElement.scrollBy({ top: 145, behavior: 'instant' });
  await wait(350);
  const original = position();
  const fill = text => {
    const field = el('.pq-assistant-composer textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  fill('图 1 有什么发现？');
  await click('[data-buddy-reference=figure]');
  await until(() => el('.pq-ref-dialog canvas'), 'preview from a Chinese question');
  await click('[data-ref-close]');
  await until(() => el('.pq-assistant-composer textarea')?.value === '图 1 有什么发现？', 'preserved draft');
  fill('对比第 1 到 99 页');
  await until(() => el('.pq-assistant-composer')?.innerText.includes('最多指定') && el('.pq-ask-submit')?.disabled, 'range warning');
  fill('结合第 2、4 页的消融实验，解释位置先验的作用。');
  await until(() => el('.pq-ask-submit:enabled'), 'valid page list');
  await click('.pq-reading-meter');
  await click('.pq-usage-sample button');
  await until(() => el('.pq-usage-text')?.textContent.includes('# Page 4'), 'ablation preview');
  const preview = el('.pq-usage-text').textContent;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await click('.pq-ask-submit');
  el('.pq-ask-submit')?.click();
  await until(() => el('.pq-reader-sidebar-chat-area')?.innerText.includes('567'), 'delayed usage');
  await click('.pq-evidence-toggle');
  await until(() => el('[data-evidence=matched] mark')?.textContent === 'Removing the position prior decreases recall', 'source verified');
  await click('[data-src-page="4"]');
  const onPage = n => el('input[name=pqPageJump]')?.value === String(n);
  const exact = () => Array.from(CSS.highlights.get('readex-pinned') ?? [], r => r.toString()).join(' ');
  await until(() => onPage(4) && exact() === 'Removing the position prior decreases recall', 'page 4 phrase');
  await until(() => Array.from(document.styleSheets).some(sheet =>
    Array.from(sheet.cssRules).some(rule => rule.selectorText === '::highlight(readex-pinned)')), 'native PDF highlight styles');
  await click('[data-pdf-back]');
  await until(() => Math.abs(position() - original) < 4, 'page 2 offset');
  const displacement = Math.abs(position() - original);
  await until(() => !CSS.highlights.has('readex-pinned'), 'highlight cleanup');
  await click('[data-src-page="4"]');
  await until(() => onPage(4) && exact(), 'second source jump');
  await wait(550);
  await click('[data-reading-note=save]');
  const links = () => document.querySelectorAll('.pq-note-editor-compact [data-type=noteAnchorLink]');
  await until(() => links().length === 2, 'two inline source links');
  const activate = link => {
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  };
  activate(links()[0]);
  await until(() => onPage(2) && exact().includes('The score combines'), 'keyboard return to the question');
  await wait(700);
  activate(links()[1]);
  await until(() => onPage(4) && exact().startsWith('Removing'), 'keyboard source jump');
  await wait(850);

  const mark = '.pq-navigation-controls button[aria-pressed]';
  await click(mark);
  await until(() => el(mark)?.getAttribute('aria-pressed') === 'true', 'bookmark saved');
  await click('.pq-navigation-controls button:first-child');
  await click('[data-pdf-panel=bookmarks]');
  await until(() => el('.pq-navigation-bookmark [data-pdf-go="4"]'), 'bookmark in navigation');
  await click('[data-pdf-panel=references]');
  await click('[data-ref-open=figure]');
  await until(() => el('.pq-ref-dialog canvas') && el('[data-ref-mention="1"] mark'), 'figure and mention');
  await click('[data-ref-crop]');
  await until(() => el('[data-ref-cancel]'), 'crop mode');
  const escape = selector => el(selector).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', bubbles: true, cancelable: true,
  }));
  escape('[data-ref-cancel]');
  await until(() => el('.pq-ref-dialog [data-ref-crop]'), 'cancel crop without closing preview');
  escape('.pq-ref-dialog');
  await until(() => !el('.pq-ref-dialog'), 'close preview');
  await click('[data-pdf-panel=outline]');
  await click('[data-pick-sections]');
  await click('[data-pdf-go="2"]');
  await click('[data-pdf-go="4"]');
  await click('[data-commit-sections]');
  await until(() => document.querySelectorAll('.pq-chosen-section').length === 2, 'two selected sections');
  fill('对照这两节，指出方法和实验的关系。');
  await until(() => el('.pq-ask-submit:enabled'), 'section question');
  await click('.pq-reading-meter');
  await click('.pq-usage-sample button');
  await until(() => el('.pq-usage-text')?.textContent.includes('# Page 4'), 'selected section preview');
  const comparison = el('.pq-usage-text').textContent;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await click('.pq-ask-submit');
  await until(() => document.querySelectorAll('.pq-buddy-source').length === 2, 'comparison answer');
  await until(() => el('[data-buddy-scope="auto"]'), 'one-shot section scope reset');
  await click('[data-reading-note=save]');
  await until(() => links().length === 5, 'appended comparison rendered immediately');
  await until(() => links()[2].textContent.includes('Method') && links()[3].textContent.includes('Ablation'), 'both section names');
  await click('[data-note-more-tools]');
  await until(() => el('[data-note-more-tools]')?.getAttribute('aria-expanded') === 'true', 'more note tools');
  await click('[data-note-more-tools]');
  await until(() => el('[data-compact-toolbar]')?.clientHeight < 42, 'one-row toolbar');
  const chat = Array.from(document.querySelectorAll('button')).find(button =>
    button.title === '问答' || button.getAttribute('aria-label') === '问答' || button.innerText.trim() === '问答');
  chat.click();
  await click('[data-buddy-scope="auto"]');
  await click('[data-scope-choice="passage"]');
  await until(() => el('.pq-fragment-text span')?.textContent, 'current passage');
  const fragment = el('.pq-fragment-text span').textContent;
  await click('.pq-reading-pin');
  fill('只用这一段解释实验。');
  await until(() => el('.pq-ask-submit:enabled'), 'focused question');
  await click('.pq-reading-meter');
  await click('.pq-usage-sample button');
  await until(() => el('.pq-usage-text')?.textContent.endsWith(fragment), 'passage preview');
  const focused = el('.pq-usage-text').textContent;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await click('.pq-ask-submit');
  await until(() => document.querySelectorAll('.pq-buddy-source').length === 3, 'passage answer');
  await until(() => el('[data-buddy-scope="passage"]'), 'passage scope retained');
  for (const status of ['elsewhere', 'missing']) {
    await click('[data-src-unverified=' + status + ']');
    await until(() => document.activeElement?.dataset.evidence === status, 'review focused for ' + status);
  }
  return { preview, comparison, focused, displacement };
}
