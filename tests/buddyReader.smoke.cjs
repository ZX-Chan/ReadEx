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
  const modes = process.env.READEX_BUDDY_ONLY === '1' ? ['conversation']
    : process.env.READEX_NOTES_ONLY === '1' ? ['notes'] : ['reader', 'conversation'];
  for (const mode of modes) {
    const profile = fs.mkdtempSync(path.join(temp, 'readex-reader-'));
    try {
      const env = { ...process.env, READEX_SMOKE_MODE: mode, READEX_SMOKE_PROFILE: profile };
      delete env.ELECTRON_RUN_AS_NODE;
      const run = spawnSync(require('electron'), [__filename], {
        stdio: 'inherit', env, windowsHide: true, timeout: 190000,
      });
      if (run.error) throw run.error;
      process.exitCode = run.status ?? 1;
      if (process.exitCode) break;
    } finally {
      // Wait for Chromium to release its file locks before removing this test's profile.
      assert.equal(path.dirname(path.resolve(profile)), temp);
      assert.match(path.basename(profile), /^readex-reader-[a-z0-9]{6}$/i);
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    }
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
  app.commandLine.appendSwitch('mute-audio');
  app.commandLine.appendSwitch('lang', 'zh-CN');
  app.on('window-all-closed', () => {});
  protocol.registerLocalPdfProtocolScheme();

  const requests = [];
  const unexpected = [];
  let backend;
  let window;
  app.whenReady().then(async () => {
    await require('./githubSyncRedirect.smoke.cjs')();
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
      if (title === 'Conference sample B') {
        await backend.invoke('library_index_paper_text', {
          paperId: sampleImport.paper.id, text: 'References [17] doi:10.1145/1234567.',
        });
      }
      // Simulate a legacy record without starting automatic reference fetching.
      if (doi) await backend.invoke('library_update_paper', {request:{paperId:sampleImport.paper.id,doi}});
    }
    const [result] = await backend.invoke('library_import_pdfs', { request: {
      paths: [file], importMode: 'keep', metadata: { [file]: { title: 'Offline reading study', publication:'Example Symposium' } },
    } });
    assert.ok(result.paper, result.message);
    // A catalog-only record and a different DOI in a real local PDF.
    const upload = path.join(profile, 'manuscript.pdf');
    await printSample(BrowserWindow, upload, '10.5555/first-page.73');
    const { createLibraryStore, createAppPaths } = require('../electron/backend/libraryStore.cjs');
    const seed = createLibraryStore(createAppPaths(app));
    try {
      const data = seed.load();
      data.papers.push({ ...result.paper, id: 'needs-file', title: 'Supplementary paper', sortOrder: 1000,
        attachments: [], doi: '10.5555/entry.80', publication: 'ICML', userNote: 'Existing notes' });
      await seed.save(data);
    } finally {
      seed.close();
    }
    let largeLibrary = false;
    let suggestionCalls = 0;
    let failSearchOnce = true;
    let failTagRefresh = false;
    let binaryReads = 0;
    const textIndexes = [];
    const services = require('./readerSettings.smoke.cjs')();
    let overviewQueue;
    const draftTest = require('./buddyDrafts.smoke.cjs')();
    const conversation = process.env.READEX_SMOKE_MODE === 'conversation' ? require('./buddyConversation.smoke.cjs')() : null;
    ipcMain.handle('paperquay:invoke', (event, command, args) => {
      if (/^(github_sync_|app_update_)/.test(command)) return services.invoke(command, args);
      if (conversation && command === 'ask_document_openai_compatible_stream') return conversation.reply(event, args);
      if (overviewQueue && command === 'ask_document_openai_compatible_stream') return draftTest.reply(event, args);
      if (overviewQueue && command === 'summarize_document_openai_compatible') return overviewQueue.generate(args.options);
      if (overviewQueue && command === 'library_update_paper' && args.request.aiSummary) {
        overviewQueue.writes.push(args.request.paperId);
      }
      if (command === 'select_pdf_file') return upload;
      if (command === 'read_binary_file_base64' && args.path === file) binaryReads++;
      if (command === 'library_index_paper_text' && args.paperId === result.paper.id) textIndexes.push(args.text);
      if (command === 'library_list_tags' && failTagRefresh) {
        failTagRefresh = false;
        throw new Error('Simulated tag refresh failure');
      }
      if (command === 'library_list_papers' && failSearchOnce && args.request?.identifierMode === 'record') {
        failSearchOnce = false;
        throw new Error('Simulated catalog read failure');
      }
      if (command === 'library_list_papers' && args.request?.search === 'readex-large-fixture') largeLibrary = true;
      if (command === 'library_list_papers' && largeLibrary) {
        const ids = args.request?.paperIds;
        if (!ids) assert.equal(args.request.allMatches, true);
        return Array.from({ length: 1205 }, (_, i) => ({
          ...result.paper, id: 'fixture-' + i, isFavorite: i === 1204, attachments: [],
          doi: i === 1204 ? '10.5555/demo.1205' : null,
          title: 'ReadEx-large-fixture ' + (i + 1) + ' · ' + (i % 3 === 0
            ? 'A Study of Reliable Page Anchors in Scholarly Articles with Multi-Line Titles'
            : 'Reading offline'),
        })).filter(paper => !ids || ids.includes(paper.id));
      }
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
      if (command === 'generate_library_agent_plan_openai_compatible_stream') {
        suggestionCalls++;
        const { papers, tool, allowContextRequest, messages } = args.options;
        assert.equal(tool, 'classify');
        assert.equal(allowContextRequest, false);
        assert.equal(messages, undefined);
        assert.deepEqual(papers.map(p => p.title).sort(), ['Conference sample A', 'Conference sample B']);
        assert.ok(papers.every(p => !p.contextText));
        return { kind: 'plan', plan: { tool, summary: '按主题归类', items: [
          ...papers.map((p, i) => ({
            paperId: p.id, title: '归类', targetCategoryName: '检索', targetCategoryParentName: i ? '视觉' : '语音',
            update: { tags: ['实验'], title: 'Unexpected' },
          })),
          { paperId: result.paper.id, title: 'Unexpected', targetCategoryName: 'Unexpected' },
          { action: 'delete-category', deleteCategoryName: 'Unexpected' },
        ] } };
      }
      if (command === 'ask_document_openai_compatible_stream') {
        requests.push(args.options);
        const focused = requests.length === 3;
        // Deliberately deliver the last events AFTER the IPC request resolves.
        const send = (kind, extra) => event.sender.send('paperquay:event', 'paperquay://qa-stream', {
          kind, requestId: args.requestId, ...extra,
        });
        setTimeout(() => {
          if (requests.length === 4) {
            send('delta', { text: '召回率一定降至 94%。[[p.4|Removing the position prior decreases recall]] 还考虑了词汇。[[p.3|The score combines lexical relevance]] 这是推测。' });
            send('done');
            return;
          }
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
    window.webContents.setAudioMuted(true);
    if (process.platform === 'win32') {
      const { bindWindowControls, handleWindowControl } = require('../electron/windowControls.cjs');
      bindWindowControls(window);
      ipcMain.handle('paperquay:window-control', (_event, action) => handleWindowControl(window, action));
    } else {
      ipcMain.handle('paperquay:window-control', () => 'normal');
    }
    const folders = conversation && require('./folderTree.smoke.cjs');
    if (folders) await folders.seed(backend);
    await window.loadFile(dist);
    const themeScript = await window.webContents.executeJavaScript(`(() => {
      const mark = performance.getEntriesByName('readex-theme-ready', 'mark')[0];
      const navigation = performance.getEntriesByType('navigation')[0];
      return !!mark && mark.startTime <= navigation.domInteractive;
    })()`);
    assert.ok(themeScript, 'Load the local theme before the app can flash its default colors');
    // Keep the hidden renderer painting. The last frame can race window shutdown.
    let frame;
    const redraw = setInterval(() => {
      if (!frame) frame = window.webContents.capturePage().catch(() => {}).finally(() => { frame = undefined; });
    }, 180);
    try {
      await services.exercisePrompt(window.webContents);
      if (conversation) {
        await folders.exercise(window.webContents, backend);
        await conversation.exercise(window.webContents);
        assert.deepEqual(unexpected, []);
        return;
      }
      if (process.env.READEX_NOTES_ONLY === '1') {
        await require('./notesWorkspace.smoke.cjs')(window, backend);
        return;
      }
      await exerciseChrome(window);
      const organize = require('./buddyOrganize.smoke.cjs');
      await window.webContents.executeJavaScript('(' + organize.toString() + ')(true)', true);
      assert.equal(suggestionCalls, 1, 'Only the explicit suggestions task calls the model');
      const restored = await backend.invoke('library_list_papers', { request: { allMatches: true } });
      assert.ok(!restored.some(p => p.title === 'Unexpected' || p.tags.some(tag => ['实验', '核对后再读', '待复现'].includes(tag.name))));
      assert.ok(!(await backend.invoke('library_list_categories')).some(c => c.name === '重排'));
      assert.equal(requests.length, 0);
      assert.deepEqual(unexpected, []);
      console.log('PASS: explicit selection, exclude, cancel, local organization, scoped model proposal, edit and undo.');
      failTagRefresh = true;
      await window.webContents.executeJavaScript('(' + exerciseLibraryRefresh.toString() + ')()', true);
      assert.equal(failTagRefresh, false);
      console.log('PASS: library refresh failure keeps the list, shows a warning and recovers after sync.');
      await exerciseLibrary(window.webContents);
      assert.equal(venueChecks, 1);
      const original = (await backend.invoke('library_list_papers',{request:{}})).find(p => p.title === 'Conference sample A');
      assert.equal(original.publication,'FSE', 'display confirmation must not silently rewrite a library record');
      const previousReads = binaryReads;
      const { preview, comparison, focused, displacement } = await window.webContents.executeJavaScript('(' + exerciseReader.toString() + ')()', true);
      assert.equal(binaryReads, previousReads, 'Buddy should reuse the viewer instead of rereading the entire file');
      assert.equal(textIndexes.length, 1, 'Readers and questions should share one local index');
      assert.deepEqual(textIndexes[0].match(/^# Page \d+/gm), ['# Page 1', '# Page 2', '# Page 3', '# Page 4']);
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
      const room = require('./readingRoom.smoke.cjs');
      const interactions = require('./readerInteractions.smoke.cjs');
      const { dialog } = require('electron');
      const target = path.join(profile, 'study.marked.pdf');
      const originalBytes = fs.readFileSync(file);
      const choosePath = dialog.showSaveDialog;
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
      try {
        await window.webContents.executeJavaScript('(' + room.toString() + ')(' + interactions.toString() + ')', true);
      } finally {
        dialog.showSaveDialog = choosePath;
      }
      const { PDFDocument, PDFName } = require('pdf-lib');
      const copy = await PDFDocument.load(fs.readFileSync(target));
      assert.deepEqual(copy.getPages().map(p => p.node.Annots()?.asArray()
        .map(ref => copy.context.lookup(ref).get(PDFName.of('Subtype')).toString())
        .filter(type => type === '/Highlight' || type === '/Underline') ?? []), [[], ['/Highlight'], [], ['/Underline']]);
      assert.deepEqual(fs.readFileSync(file), originalBytes);
      assert.equal(requests.length, 4, 'Only the explicit pair send should invoke Buddy in the reading room');
      const pair = requests[3];
      assert.equal(pair.documentText, '');
      assert.equal(pair.title, '');
      assert.equal(pair.messages.length, 1);
      assert.doesNotMatch(JSON.stringify(pair.messages), /Private unsent draft|Removing the position prior/);
      assert.deepEqual(pair.messages[0].attachments.map(a => [a.kind, a.pdfLocation.pageNumber, !!a.dataUrl]),
        [['quote', 1, false], ['quote', 3, false]]);
      assert.match(pair.messages[0].attachments[1].textContent, /Trends across/);
      console.log('PASS: local question, isolated pair, preserved draft and attachments, sentence checks, calculation and batch preview.');
      assert.deepEqual(unexpected, []);
      const [linked] = await backend.invoke('library_list_papers', { request: { paperIds: ['needs-file'] } });
      assert.equal(linked.attachments.length, 1);
      assert.equal(linked.doi, '10.5555/entry.80');
      assert.equal(linked.userNote, 'Existing notes');
      assert.notEqual(linked.attachments[0].storedPath, upload);
      assert.deepEqual(fs.readFileSync(linked.attachments[0].storedPath), fs.readFileSync(upload));
      // Simulated restart leaves the modal open, so run the directory keyboard
      // checks before the settings test takes ownership of Escape.
      await require('./notesWorkspace.smoke.cjs')(window, backend);
      await services.exercise(window.webContents);
      // A capture still pending when the renderer reloads can be orphaned by Chromium.
      clearInterval(redraw);
      await frame;
      largeLibrary = false;
      overviewQueue = require('./overviewQueue.smoke.cjs')();
      await overviewQueue.exercise(window, dist, draftTest);
      // Native fullscreen hides this test window and can suspend animation frames
      // after a reload. Run it after all pointer-driven reader interactions.
      await exerciseWindowControls(window);
      console.log('PASS: shared overview queue, stop scheduling on disable, no extra call or write on reload.');
      assert.equal(requests.length, 4);
      assert.deepEqual(unexpected, []);
      console.log('PASS: settings search, keyboard focus, sync draft recovery, stable refresh and explicit update install.');
      console.log('PASS: scenes, immersive reading, width, draft, layered Escape, window, clock, shelf, queue undo, DOI handoff, reminder, recall cards, ruler, original-page return, abbreviation lookup, multi-page highlights, PDF copy, local PNG preview, closed-tab recovery and paging across 1,205 papers.');
      console.log('PASS: / + hey, local DOI, retry, mentions, PDF preview and attachment, separate FSE filters, ACL long/short grades and evidence, selective metadata save, local lookup, reference preview and crop, offline PDF, three matching previews, delayed usage, exact quotes, return, note append + anchors, outline, comparison, bookmarks and one-passage mode.');
    } finally {
      clearInterval(redraw);
      await frame;
    }
  }).catch(error => {
    console.error(error);
    process.exitCode = 1;
  }).finally(async () => {
    // Let the renderer finish its unload handlers and drain IPC before closing
    // the backend. Abrupt app.exit() can race queued Windows I/O completions.
    if (window && !window.isDestroyed()) {
      console.log('Closing the isolated reader window.');
      await window.loadURL('about:blank').catch(() => {});
      window.destroy();
    }
    backend?.close();
    console.log('Closed the isolated window and library.');
    if (process.exitCode) app.exit(process.exitCode);
    else app.quit();
  });
}

async function printSample(BrowserWindow, file, doi) {
  const pages = [
    '1 Introduction\nThis study compares approaches to document search. See Figure 1. We measure mean reciprocal rank (MRR).',
    '2 Method\n2.1 Context\nThe score combines lexical relevance and a position prior.\nWe report MRR.',
    '3 Training\nThe training split contains six collections.\nFigure 1. Trends across the training collections.',
    '4 Ablation\nRemoving the position prior decreases recall from 81 percent to 69 percent.',
  ];
  if (doi) pages[0] = 'Supplementary paper\nDOI: ' + doi;
  const html = '<style>@page{size:A4} section{break-after:page;padding:70px;font:17px/1.7 serif}</style>' +
    pages.map(body => '<section>' + body.replaceAll('\n', '<br>') + '</section>').join('');
  const maker = new BrowserWindow({ show: false });
  await maker.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  fs.writeFileSync(file, await maker.webContents.printToPDF({ preferCSSPageSize: true }));
  maker.destroy();
}

async function exerciseChrome(win) {
  const contents = win.webContents;
  const run = fn => contents.executeJavaScript('(' + fn.toString() + ')()', true);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; i < 120 && !await run(() => document.querySelector('[data-paper-row-id]') !== null); i++) await wait(80);
  await wait(320);
  const edges = () => run(() => {
    const list = document.querySelector('[data-tour="paper-list"]').getBoundingClientRect();
    const [sidebar, details] = [...document.querySelectorAll('.pq-library-workspace [role=separator][aria-orientation=vertical]')];
    return [sidebar, details].map((handle, index) => {
      const r = handle.getBoundingClientRect();
      const edge = index ? document.querySelector('[data-tour="ai-summary"]').getBoundingClientRect().left : list.left;
      const line = handle.firstElementChild.getBoundingClientRect();
      return {
        offset: r.x + r.width / 2 - edge, rule: line.x + line.width / 2 - edge,
        hit: handle.contains(document.elementFromPoint(edge, r.y + r.height / 2)),
      };
    });
  });
  for (const item of await edges()) {
    assert.ok(Math.abs(item.offset) <= 1 && Math.abs(item.rule) <= 1 && item.hit, 'Divider and drag target must overlap panel edge, offset ' + item.offset);
  }
  // Exercise a real change of both color mode and landscape before dragging.
  const switchAppearance = async (mode, scene) => {
    await contents.executeJavaScript('(' + (async (mode, scene) => {
      const click = async selector => {
        for (let i = 0; i < 60; i++) {
          const target = document.querySelector(selector);
          if (target?.offsetWidth) {
            target.click();
            await new Promise(resolve => setTimeout(resolve, 80));
            return;
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw Error('Theme control not found: ' + selector);
      };
      await click('[data-theme-gallery]');
      await click('dialog[open] [data-mode=' + mode + ']');
      await click('dialog[open] [data-landscape=' + scene + ']');
      await click('dialog[open] button[aria-label="关闭"]');
    }).toString() + ')(...' + JSON.stringify([mode, scene]) + ')', true);
    await wait(180);
    assert.deepEqual(await run(() => [document.documentElement.classList.contains('dark'), document.documentElement.dataset.scene]), [mode === 'dark', scene]);
  };
  await switchAppearance('dark', 'rain');
  await switchAppearance('light', 'pine');
  const cursor = await run(async () => {
    const separator = document.querySelector('[aria-label="拖动调整检查器宽度"]');
    const value = getComputedStyle(separator).cursor;
    if (matchMedia('(forced-colors: active)').matches) return value === 'col-resize';
    const url = value.match(/^url\("(.+?)"\) 12 12, col-resize$/)?.[1];
    if (!url) return false;
    const icon = new Image();
    icon.src = url;
    await icon.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(icon, 0, 0);
    const pixels = new Uint32Array(ctx.getImageData(0, 0, 24, 24).data.buffer);
    return pixels.filter(p => (p >>> 24) > 220 && (p & 255) < 60).length > 24 &&
      pixels.filter(p => (p >>> 24) > 220 && (p & 255) > 230).length > 24;
  });
  assert.ok(cursor, 'A high-contrast resize cursor must load with the hotspot on the divider');
  const start = await run(() => {
    const el = document.querySelector('[aria-label="拖动调整检查器宽度"]');
    const initial = el.getBoundingClientRect().left;
    el.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowLeft', bubbles:true, cancelable:true }));
    return initial;
  });
  await wait(350);
  assert.ok(await run(() => document.querySelector('[aria-label="拖动调整检查器宽度"]').getBoundingClientRect().left) < start);
  for (const item of await edges()) assert.ok(Math.abs(item.offset) <= 1 && Math.abs(item.rule) <= 1 && item.hit);
  await run(() => document.querySelector('[aria-label="拖动调整检查器宽度"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await wait(350);
  const handlePosition = () => run(() => {
    const rect = document.querySelector('[aria-label="拖动调整检查器宽度"]').getBoundingClientRect();
    return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
  });
  const position = await handlePosition();
  let cursorType;
  const observeCursor = (_, type) => { cursorType = type; };
  contents.on('cursor-changed', observeCursor);
  contents.sendInputEvent({ type: 'mouseMove', x: position.x - 40, y: position.y });
  await wait(90);
  contents.sendInputEvent({ type: 'mouseMove', ...position });
  await wait(90);
  contents.sendInputEvent({ type: 'mouseDown', ...position, button: 'left', clickCount: 1 });
  await wait(90);
  const target = { x: position.x - 28, y: position.y };
  contents.sendInputEvent({ type: 'mouseMove', ...target, modifiers: ['leftButtonDown'] });
  await wait(160);
  assert.ok(await run(() => getComputedStyle(document.querySelector('[data-paper-row-id]')).cursor ===
    getComputedStyle(document.querySelector('[aria-label="拖动调整检查器宽度"]')).cursor), 'Keep the drag cursor across other controls');
  contents.off('cursor-changed', observeCursor);
  if (process.platform === 'win32' && !await run(() => matchMedia('(forced-colors: active)').matches)) {
    assert.equal(cursorType, 'custom', 'Windows must keep the outlined cursor during a drag');
  }
  contents.sendInputEvent({ type: 'mouseUp', ...target, button: 'left', clickCount: 1 });
  await wait(350);
  assert.ok(await run(() => getComputedStyle(document.querySelector('[data-paper-row-id]')).cursor !==
    getComputedStyle(document.querySelector('[aria-label="拖动调整检查器宽度"]')).cursor), 'Release the drag cursor');
  assert.ok(Math.abs((await handlePosition()).x - target.x) <= 1, 'The inspector edge follows the pointer');
  for (const item of await edges()) assert.ok(Math.abs(item.offset) <= 1 && Math.abs(item.rule) <= 1 && item.hit);
  await run(() => document.querySelector('[aria-label="拖动调整检查器宽度"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
}

async function exerciseWindowControls(win) {
  if (process.platform === 'darwin') return;
  const contents = win.webContents;
  const run = fn => contents.executeJavaScript('(' + fn.toString() + ')()', true);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const button = () => run(() => {
    const buttons = [...document.querySelectorAll('.pq-window-actions button')];
    const el = buttons[1];
    const widths = buttons.map(b => b.getBoundingClientRect().width);
    const glyphs = buttons.map(b => {
      const svg = b.querySelector('svg');
      return svg.getBBox().width * svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    });
    return { title: el.title, icon: el.querySelector('svg').innerHTML, widths, glyphs };
  });
  const normal = await button();
  assert.equal(normal.title, '最大化');
  const checkSquare = ({ widths, glyphs }) => {
    assert.deepEqual(widths, [36, 36, 36]);
    // A closed box should not extend beyond the horizontal stroke of the minus.
    assert.ok(glyphs[1] <= glyphs[0] + 0.5 && glyphs[1] >= glyphs[2], 'Window glyphs: ' + glyphs);
  };
  checkSquare(normal);
  if (process.platform === 'win32') {
    // Windows sends enter-full-screen before isFullScreen() changes. Exercise
    // the real native window without allowing it to take focus or user input.
    win.setFocusable(false);
    win.setSkipTaskbar(true);
    win.setOpacity(0);
    win.setIgnoreMouseEvents(true);
    try {
      assert.equal(win.getOpacity(), 0);
      const click = () => run(() => document.querySelector('.pq-window-actions button:nth-child(2)').click());
      const f11 = () => {
        for (const type of ['keyDown', 'keyUp']) contents.sendInputEvent({ type, keyCode: 'F11' });
      };
      const expectMode = async (mode, label) => {
        const deadline = Date.now() + 3500;
        for (;;) {
          await wait(80);
          const state = win.isFullScreen() ? 'fullscreen' : win.isMaximized() ? 'maximized' : 'normal';
          const ui = await button();
          if (state === mode && ui.title === label) return ui.icon;
          if (Date.now() >= deadline) throw Error('Expected ' + mode + ', got ' + state + ' / ' + ui.title);
        }
      };
      await click();
      const maximized = await expectMode('maximized', '还原');
      checkSquare(await button());
      win.setFullScreen(true);
      const full = await expectMode('fullscreen', '退出全屏');
      assert.equal(new Set([normal.icon, maximized, full]).size, 3);
      await click();
      assert.equal(await expectMode('maximized', '还原'), maximized);
      await click();
      await expectMode('normal', '最大化');
      f11();
      assert.equal(await expectMode('fullscreen', '退出全屏'), full);
      f11();
      assert.equal(await expectMode('normal', '最大化'), normal.icon);
    } finally {
      win.hide();
      win.setIgnoreMouseEvents(false);
      win.setFocusable(true);
    }
    return;
  }
  for (const mode of ['maximized', 'fullscreen', 'normal']) {
    contents.send('paperquay:event', 'readex:window-mode', mode);
    await wait(120);
    const after = await button();
    assert.equal(after.title, { normal: '最大化', maximized: '还原', fullscreen: '退出全屏' }[mode]);
    assert.equal(after.icon === normal.icon, mode === 'normal');
  }
}

async function exerciseLibraryRefresh() {
  const sync = () => window.dispatchEvent(new CustomEvent('paperquay:library-data-updated', { detail: { source: 'github-sync' } }));
  const waitForWarning = async expected => {
    for (let i = 0; i < 80; i++) {
      const visible = [...document.querySelectorAll('[role=alert]')].some(el => el.offsetWidth && el.innerText.includes('文库刷新失败'));
      if (visible === expected) return;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    throw Error('Expected library refresh warning visibility ' + expected);
  };
  sync();
  await waitForWarning(true);
  if (!document.querySelector('[data-paper-row-id]')?.offsetWidth) throw Error('Refresh failure hid the previous list');
  sync();
  await waitForWarning(false);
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
  // Settings load on first use. Escape clears the search before closing.
  const settings = 'document.querySelector(".paperquay-settings header input")';
  const control = key => evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {
    key: ${JSON.stringify(key)}, ctrlKey: true, bubbles: true, cancelable: true
  }))`);
  await control(',');
  await until('!!' + settings);
  await control('f');
  await until('document.activeElement === ' + settings);
  await press('Z', 'z');
  await until(settings + '.value === "z"');
  await press('Escape');
  await until(settings + '?.value === ""');
  await press('Escape');
  await until('!' + settings);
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
  const paste = async value => evaluate(`(() => {
    const field = ${input};
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await paste('https://doi.org/10.1145/1234567');
  await until('!!document.querySelector("[data-retry-search]")');
  assert.equal(await evaluate('!!document.querySelector("[data-add-missing]")'), false);
  await evaluate('document.querySelector("[data-retry-search]").click()');
  const single = 'document.querySelectorAll("[data-paper-row-id]").length===1 && document.querySelector("[data-paper-row-id]").innerText.includes';
  await until(single + '("Conference sample A")');
  await evaluate('document.querySelector("[data-id-search=body]").click()');
  await until(single + '("Conference sample B") && document.querySelector("[data-paper-row-id]").innerText.includes("References [17]")');
  await paste('');
  await until('document.querySelectorAll("[data-paper-row-id]").length===6');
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
  await until('document.querySelectorAll("[data-paper-row-id]").length===6 && !document.querySelector(".pq-model-menu")');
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
  // Click on the first enabled frame, even if the local text index is still
  // loading. Opening the same PDF again would discard this jump.
  const next = 'button[title="下一页"]:enabled';
  let firstTarget;
  const earlyClick = new MutationObserver(() => {
    const button = el(next);
    if (!button) return;
    earlyClick.disconnect();
    firstTarget = pageTwo();
    button.click();
  });
  earlyClick.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  try {
    sample.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await until(() => firstTarget !== undefined, 'first page navigation');
    if (!firstTarget) throw Error('Next was enabled before the second page existed');
    await until(() => el('.pq-reading-meter')?.textContent.includes('tokens'), 'local index');
    if (el('.pq-note-editor-compact')) throw Error('Notes mounted before first use');
    await until(() => pageTwo() && el('.pq-scope-page')?.textContent.includes('2'), 'page 2 focus');
    if (firstTarget !== pageTwo()) throw Error('The initial page was replaced during navigation');
  } finally {
    earlyClick.disconnect();
  }
  await wait(550);
  pageTwo().parentElement.parentElement.scrollBy({ top: 145, behavior: 'instant' });
  await wait(350);
  const original = position();
  const fill = text => {
    const field = el('.pq-assistant-composer textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  fill('给这篇论文打标签 RAG、复现，归到 检索/重排');
  await until(() => el('[data-local-action]'), 'local paper command');
  await click('.pq-ask-submit');
  await until(() => el('[data-org-apply]:enabled'), 'review paper changes');
  if (!el('.rx-org-row').innerText.includes('复现') || !el('.rx-org-title').innerText.includes('Offline reading study')) {
    throw Error('Organization preview must use the current paper');
  }
  await click('[data-org-apply]');
  await click('[data-org-undo]');
  await until(() => !el('.rx-organize'), 'reader undo');
  fill('记个便签：检查表 2');
  await until(() => el('[data-local-action]'), 'reminder command');
  await click('.pq-ask-submit');
  await until(() => el('[data-slip-draft]')?.value === '检查表 2', 'editable reminder');
  await click('.rx-slip-form button[aria-label="关闭"]');
  fill('跳到第 999 页');
  await until(() => el('[data-local-action]'), 'jump command');
  await click('.pq-ask-submit');
  await until(() => el('[data-local-action][role=alert]'), 'jump range');
  fill('图 1 有什么发现？');
  await until(() => el('[data-pin-reference=figure]'), 'separate reference pin');
  if (!el('.rx-reader-status').innerText.includes('Method') && !el('.rx-reader-status').innerText.includes('Context')) {
    throw Error('A draft moved the reader’s current section');
  }
  if (!el('.pq-reading-pin').title.includes('2')) throw Error('Pin targets a figure instead of the visible page');
  await click('.pq-reading-pin');
  fill('');
  await until(() => el('.pq-scope-page').innerText.includes('2'), 'pin original reading page');
  await click('.pq-reading-pin');
  fill('图 1 有什么发现？');
  await click('[data-pin-reference=figure]');
  fill('');
  await until(() => el('.pq-scope-page').innerText.includes('3'), 'pin figure separately');
  await click('.pq-reading-pin');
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
  fill('为什么这几行差这么多？');
  const switchFocus = () => el('[data-switch-buddy-focus]');
  await until(() => switchFocus()?.innerText.includes('p.2'), 'follow current page across a page change');
  switchFocus().click();
  await until(() => switchFocus()?.textContent.includes('p.4') && switchFocus().parentElement.textContent.includes('上轮'),
    'use previous page while the PDF scrolls to page 4');
  await wait(300);
  if (!switchFocus()?.textContent.includes('p.4')) throw Error('Scrolling cleared the selected question context');
  if (!onPage(4)) throw Error('Changing question context moved the PDF');
  fill('');
  await until(() => !switchFocus(), 'clear one-turn page override');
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
  const attached = () => document.querySelectorAll('.pq-attachment-preview').length;
  const beforePin = attached();
  await click('[data-ref-pin]');
  await until(() => !el('.pq-ref-dialog') && el('[data-pin-page="3"] img')?.naturalWidth, 'pin figure beside page 4');
  if (!onPage(4) || attached() !== beforePin) throw Error('Pinning changed the page or added an attachment');
  await click('[data-pin-cover]');
  await until(() => el('[data-cover-choice=figure][aria-pressed=true]') && el('.rx-jacket-preview img')?.naturalWidth, 'preview a jacket with a figure');
  await click('[data-save-jacket]');
  await until(() => !el('.rx-jacket-studio') && el('[data-pin-plus]'), 'save local jacket');
  await click('[data-pin-plus]');
  await until(() => el('[data-pin-fit]')?.innerText === '150%', 'zoom pinned crop');
  await click('[data-pin-fold]');
  await until(() => el('[data-pin-page="3"][data-folded]'), 'minimize pinned crop');
  await click('[data-pin-fold]');
  await until(() => el('[data-pin-page="3"] img')?.naturalWidth, 'restore pinned crop');
  await click('[data-pin-close]');
  await until(() => !el('[data-pin-page]'), 'close pinned crop');
  if (!el('[data-pdf-panel=outline]')) await click('.pq-navigation-controls button:first-child');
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
