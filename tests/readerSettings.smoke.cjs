// All sync and update calls in the desktop smoke test stop here. Never use a live account or updater.
const assert = require('node:assert/strict');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = function offlineSettings() {
  const cfg = {
    enabled: true, owner: 'sample', repo: 'library', branch: 'main', releaseTag: 'readex-blobs',
    tokenConfigured: true, includePdfs: true, includeSettings: false, includeDerived: false,
    autoSyncOnStartup: false, autoSyncIntervalMinutes: 0, lastSyncedAtMs: 0, lastSyncStatus: '',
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
    await click('[data-update-card] button', '下载安装包');
    await click('[data-update-card] button', '稍后');
    assert.equal(calls.installs, 0);
    await tab('同步与备份');
    await edit('sample/');
    await tab('网络与更新');
    await click('[data-update-card] button', '保存并重启');
    await until(() => run(() => !!document.querySelector('[data-sync-save-error]')), 'installation waits for a valid connection');
    assert.equal(calls.installs, 0);
    assert.equal(await repo(), 'sample/');
    await click('[data-sync-panel] button', '放弃改动');
    await tab('网络与更新');
    broadcast('start', 'Sync in progress');
    await until(() => run(() => [...document.querySelectorAll('[data-update-card] button')].some(b =>
      b.innerText.includes('保存并重启') && b.disabled)), 'sync blocks restart');
    broadcast('failed', 'Sync interrupted');
    await click('[data-update-card] button', '保存并重启');
    await until(() => calls.installs, 'install command after saving');
    assert.equal(calls.downloads, 1);
    assert.equal(calls.installs, 1);
    assert.equal(calls.saves, 1);
    assert.equal(calls.runs, 1);
    assert.deepEqual(unknown, []);
  }
  return { invoke, exercise };
};
