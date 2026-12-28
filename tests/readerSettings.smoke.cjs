// All sync and update calls in the desktop smoke test stop here. Never use a live account or updater.
const assert = require('node:assert/strict');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = function offlineSettings() {
  const cfg = {
    enabled: true, owner: 'sample', repo: 'library', branch: 'main', releaseTag: 'readex-blobs',
    tokenConfigured: true, includePdfs: true, includeSettings: false, includeDerived: false,
    autoSyncOnStartup: false, autoSyncIntervalMinutes: 0, lastSyncedAtMs: Date.now(), lastSyncStatus: 'warning',
    lastSyncMessage: '双向同步完成：PDF 上传 0 / 下载 0。（另有 40 项未完成，请展开查看并重试）',
    lastSyncWarnings: Array.from({ length: 40 }, (_, i) => '下载 PDF 失败 (Paper (' + (i + 1) + ').pdf): Redirect was cancelled'),
  };
  const status = { currentVersion: '1.4.0', checkStatus: 'idle', checkedAtMs: 0 };
  let statusReads = 0;
  const calls = { reads: 0, saves: 0, runs: 0, checks: 0, downloads: 0, installs: 0 };
  const unknown = [];

  async function invoke(command, args) {
    switch (command) {
      case 'github_sync_get_settings':
        calls.reads++;
        return cfg;
      case 'github_sync_update_settings':
        calls.saves++;
        if (args.settings.repo === 'edited') throw Error('Simulated connection save failure');
        Object.assign(cfg, args.settings);
        return cfg;
      case 'github_sync_run':
        calls.runs++;
        await wait(100);
        cfg.lastSyncedAtMs = Date.now();
        cfg.lastSyncStatus = 'success';
        cfg.lastSyncWarnings = [];
        cfg.lastSyncMessage = 'Offline success';
        return { ok: true, mode: args.mode, syncedAtMs: cfg.lastSyncedAtMs, warnings: [], message: 'Offline success' };
      case 'app_update_get_status':
        statusReads++;
        if (statusReads === 1) {
          calls.checks++; // A main-process check already in flight before this renderer mounted.
          return { ...status, checking: true, checkStatus: 'checking' };
        }
        if (statusReads === 2) {
          assert.equal(args?.waitForIdle, true);
          Object.assign(status, {
            checkStatus: 'update-available', checkedAtMs: Date.now(), latestVersion: '1.4.1-demo',
            hasUpdate: true, canDownload: true, assetSize: 1234567,
            releaseNotes: '# ReadEx v1.4.1-demo\n## 本次更新\n- **高亮对读** 支持 `PDF`\n- [说明](https://example.com)\n![test](https://example.com/image.png)\n## What’s new\n- Other language',
          });
        }
        return status;
      case 'app_update_check':
        calls.checks++;
        return status;
      case 'app_update_download':
        calls.downloads++;
        return Object.assign(status, {
          downloaded: true, canInstall: true, autoUpdateSupported: true, assetName: 'ReadEx-Windows-x64.exe',
        });
      case 'app_update_install':
        calls.installs++;
        return status;
      default:
        unknown.push(command);
        throw Error('Unexpected service call: ' + command);
    }
  }

  async function exercisePrompt(contents) {
    const run = fn => contents.executeJavaScript('(' + fn + ')()', true);
    for (let i = 0; i < 70 && !await run(() => !!document.querySelector('[data-update-prompt]')); i++) await wait(80);
    const preview = await run(() => {
      const root = document.querySelector('[data-update-prompt]');
      if (!root) return null;
      return [root.querySelector('li strong')?.textContent, root.querySelector('code')?.textContent,
        root.querySelector('a')?.href, !!root.querySelector('img'), root.innerText];
    });
    assert.ok(preview, 'Launch must offer an available release');
    assert.deepEqual(preview.slice(0, 4), ['高亮对读', 'PDF', 'https://example.com/', false]);
    assert.doesNotMatch(preview[4], /##|Other language|下载后由你|\*\*/);
    assert.equal(calls.downloads, 0);
    await run(() => document.querySelector('[data-update-prompt] input[type=checkbox]').click());
    await run(() => [...document.querySelectorAll('[data-update-prompt] button')].find(b => b.innerText.includes('稍后')).click());
    await wait(120);
    assert.equal(await run(() => !!document.querySelector('[data-update-prompt]')), false);
    assert.equal(await run(() => localStorage.getItem('readex-update-prompts')), 'off');
    await run(() => document.querySelector('[data-update-badge]').click());
    await wait(160);
    assert.equal(await run(() => !!document.querySelector('[data-update-prompt]')), true);
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await wait(160);
    assert.equal(await run(() => !!document.querySelector('[data-update-prompt]')), false);
    assert.equal(calls.downloads, 0);
    console.log('PASS: automatic update prompt, Markdown, no remote images, opt out, reopen and Escape.');
  }

  async function exercise(contents) {
    const run = (fn, ...args) => contents.executeJavaScript('(' + fn + ')(...' + JSON.stringify(args) + ')', true);
    const until = async (fn, label) => {
      const deadline = Date.now() + 8000;
      while (!await fn()) {
        if (Date.now() > deadline) throw Error('Settings timed out: ' + label + ' ' + JSON.stringify(calls));
        await wait(60);
      }
    };
    const click = async (selector, label) => {
      await until(() => run((s, name) => {
        const b = [...document.querySelectorAll(s)].find(button => !button.disabled &&
          button.getClientRects().length && (!name || button.innerText.includes(name)));
        b?.click();
        return !!b;
      }, selector, label), label || selector);
      await wait(105);
    };
    const tab = label => click('.rx-prefs-nav button', label);
    const repo = () => run(() => document.querySelector('#pref-gh-sync-repo')?.value);
    const edit = value => run(v => {
      const field = document.querySelector('#pref-gh-sync-repo');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, v);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const close = () => click('.paperquay-settings header [aria-label="关闭"]');
    await click('[data-tour="settings"]');
    await tab('同步与备份');
    await until(async () => await repo() === 'sample/library', 'saved address');
    await until(() => run(() => !!document.querySelector('[data-sync-download-failures]')), 'PDF failure summary');
    assert.deepEqual(await run(() => {
      const panel = document.querySelector('[data-sync-panel]');
      const list = panel.querySelector('[data-sync-download-failures]');
      return [list.open, list.querySelector('summary').innerText, panel.innerText.includes('同步完成'),
        panel.innerText.includes('重试双向同步')];
    }), [false, '40 份 PDF 下载失败 · 下载跳转被取消', false, true]);
    await click('[data-sync-download-failures] summary');
    assert.equal(await run(() => document.querySelector('[data-sync-download-failures] li:last-child').innerText), 'Paper (40).pdf');
    // Model a renderer that is observing a sync started in another window.
    const broadcast = (phase, message) => contents.send('paperquay:event', 'paperquay://github-sync-progress',
      { phase, message, timestamp: Date.now(), mode: 'sync', completed: 0, total: 0 });
    broadcast('start', 'External sync starting');
    await until(() => run(() => document.querySelector('[data-sync-panel]')?.innerText.includes('External sync')), 'observing sync');
    broadcast('failed', 'External sync failed');
    await until(() => run(() => document.querySelector('[data-sync-panel] [role=alert]')?.innerText.includes('External sync failed')), 'external failure');
    await wait(120);
    const start = calls.reads;
    await click('[data-sync-panel] button', '重试双向同步');
    await until(() => calls.reads > start, 'reload after sync');
    await wait(520);
    assert.equal(calls.reads, start + 1, 'one read after completion, no replay loop');
    assert.equal(calls.runs, 1);
    assert.equal(await run(() => !!document.querySelector('[data-sync-download-failures]')), false);
    console.log('PASS: 40 saved PDF failures share one expandable reason and disappear after retry.');
    cfg.conflicts = [{ paperId: 'p1', title: 'Test', revision: 'first', previous: [], local: 'One', remote: 'Two' }];
    await tab('网络与更新');
    await tab('同步与备份');
    await click('[data-remark-conflicts] summary');
    await click('[data-remark-conflicts] button', '合并两版');
    await run(() => {
      const area = document.querySelector('[data-remark-conflicts] textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, 'Draft with a source');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await tab('网络与更新');
    await tab('同步与备份');
    assert.deepEqual(await run(() => [document.querySelector('[data-remark-conflicts] textarea')?.value,
      document.querySelector('[data-remark-conflicts] details')?.open]), ['Draft with a source', true]);
    await click('[data-remark-conflicts] button', '放弃草稿');
    assert.equal(await run(() => !!document.querySelector('[data-remark-conflicts] textarea')), false);
    cfg.conflicts = [];
    await edit('sample/');
    await close();
    await until(() => run(() => !!document.querySelector('[data-sync-save-error]')), 'incomplete address blocked');
    await edit('https://github.com/sample/edited.git');
    await tab('网络与更新');
    await tab('同步与备份');
    assert.equal(await repo(), 'https://github.com/sample/edited.git');
    await tab('网络与更新');
    assert.equal(calls.saves, 0, 'switching tabs does not write a partial connection');
    await close();
    await until(() => run(() => document.querySelector('[data-sync-save-error]')?.textContent.includes('Simulated')), 'save failure');
    assert.equal(await repo(), 'https://github.com/sample/edited.git');
    assert.doesNotMatch(await run(() => document.querySelector('[data-sync-save-error]').textContent), /paperquay:invoke/);
    assert.equal(calls.saves, 1);
    await click('[data-sync-panel] button', '放弃改动');
    assert.equal(await repo(), 'sample/library');
    await close();

    await click('[data-tour="settings"]');
    await tab('网络与更新');
    await until(() => run(() => document.querySelector('[data-update-card]')?.innerText.includes('1.4.1-demo')), 'shared update');
    assert.equal(calls.checks, 1);
    assert.equal(statusReads, 2, 'reload observes one completion without polling');
    assert.equal(await run(() => document.querySelector('#pref-update-prompts').checked), false);
    assert.equal(await run(() => document.querySelector('.paperquay-settings header input').placeholder), '搜索设置');
    await click('#pref-update-prompts');
    assert.notEqual(await run(() => localStorage.getItem('readex-update-prompts')), 'off');
    await click('[data-update-card] button', '下载更新');
    assert.equal(calls.installs, 0);
    await tab('同步与备份');
    await edit('sample/');
    await tab('网络与更新');
    await click('[data-update-card] button', '保存并重启');
    assert.equal(await run(() => !!document.querySelector('[data-draft-warning]')), false);
    await until(() => run(() => !!document.querySelector('[data-sync-save-error]')), 'installation waits for a valid connection');
    assert.equal(calls.installs, 0);
    assert.equal(await repo(), 'sample/');
    await click('[data-sync-panel] button', '放弃改动');
    await close();
    await click('[data-tour="workspace-agent"]');
    await until(() => run(() => document.querySelector('form.pq-chat-composer textarea')?.offsetWidth), 'Buddy composer');
    await run(() => {
      const field = document.querySelector('form.pq-chat-composer textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'Keep this during restart');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('[data-tour="settings"]');
    await tab('网络与更新');
    broadcast('start', 'Sync in progress');
    await until(() => run(() => [...document.querySelectorAll('[data-update-card] button')].some(b =>
      b.innerText.includes('保存并重启') && b.disabled)), 'sync blocks restart');
    broadcast('failed', 'Sync interrupted');
    await click('[data-update-card] button', '保存并重启');
    await until(() => run(() => !!document.querySelector('[data-draft-warning]')), 'restart warning for unsent Buddy drafts');
    assert.equal(calls.installs, 0);
    await click('[data-update-card] button', '取消');
    assert.equal(await run(() => !!document.querySelector('[data-draft-warning]')), false);
    assert.equal(await run(() => document.querySelector('form.pq-chat-composer textarea')?.value), 'Keep this during restart');
    await click('[data-update-card] button', '保存并重启');
    await click('[data-update-card] button', '仍然重启');
    await until(() => calls.installs, 'install command after saving');
    assert.equal(calls.downloads, 1);
    assert.equal(calls.installs, 1);
    assert.equal(calls.saves, 1);
    assert.equal(calls.runs, 1);
    assert.deepEqual(unknown, []);
  }
  return { invoke, exercise, exercisePrompt };
};
