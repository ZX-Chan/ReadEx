import assert from 'node:assert/strict';
import test from 'node:test';
import { findPreferences } from '../src/features/reader/preferenceSearch.ts';

test('settings search locates the actual control in either language, including formerly hidden groups', () => {
  for (const [word, section, target] of [
    ['自定义列', 'library', 'pref-columns'],
    ['文库 自定义列', 'library', 'pref-columns'],
    ['预热', 'models', 'pref-prewarm-reader-cli'],
    ['coDEX', 'models', 'pref-local-cli'],
    ['agy', 'models', 'pref-local-cli'],
    ['本地 CLI', 'models', 'pref-local-cli'],
    ['local cli', 'models', 'pref-local-cli'],
    ['hermes', 'models', 'pref-local-cli'],
    ['opencode', 'models', 'pref-local-cli'],
    ['pi', 'models', 'pref-local-cli'],
    ['claude CLI', 'models', 'pref-local-cli'],
    ['功能绑定', 'models', 'pref-bindings'],
    ['备份', 'sync', 'pref-backup'],
    ['portable backup', 'sync', 'pref-backup'],
    ['提示词', 'summaryQa', 'pref-prompts'],
    ['阅读灯', 'translation', 'pref-paper-light'],
    ['reading guide', 'translation', 'pref-reading-guide'],
    ['标题翻译', 'library', 'pref-title-translate'],
    ['反色', 'translation', 'pref-pdf-dark-invert'],
    ['代理', 'updates', 'pref-http-proxy'],
    ['自动翻译', 'translation', 'pref-auto-select'],
    ['思考过程', 'summaryQa', 'pref-agent-reasoning-display'],
  ]) {
    const hit = findPreferences(word)[0];
    assert.deepEqual([hit?.section, hit?.target], [section, target], word);
  }
  const local = findPreferences('codex')[0];
  assert.equal(local.zh, '本地 CLI');
  assert.equal(local.en, 'Local CLI');
  for (const word of ['WebDAV', 'RAG', 'MinerU', 'absent-control-2026']) assert.equal(findPreferences(word).length, 0);
});
