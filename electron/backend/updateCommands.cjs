function cleanVersion(value) {
  const text = String(value ?? '').trim().replace(/^app-v/i, '').replace(/^v/i, '');
  const match = text.match(/\d+(?:\.\d+){0,2}(?:[-+][0-9A-Za-z.-]+)?/);
  return match ? match[0] : '';
}

function compareVersionParts(left, right) {
  for (let index = 0; index < 3; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) {
      return delta > 0 ? 1 : -1;
    }
  }
  return 0;
}

function compareVersions(leftValue, rightValue) {
  const left = cleanVersion(leftValue);
  const right = cleanVersion(rightValue);
  if (!left || !right) {
    return left === right ? 0 : left ? 1 : -1;
  }
  const [leftCore] = left.split('-');
  const [rightCore] = right.split('-');
  return compareVersionParts(
    leftCore.split('.').map((part) => Number.parseInt(part, 10) || 0),
    rightCore.split('.').map((part) => Number.parseInt(part, 10) || 0),
  );
}

function getAutoUpdateSupport() {
  return {
    supported: false,
    channel: 'disabled',
    reason: 'disabled',
  };
}

function createUpdateCommands(context) {
  const { app } = context;
  const buildDisabledStatus = () => ({
    currentVersion: cleanVersion(app.getVersion()),
    latestVersion: '',
    hasUpdate: false,
    releaseUrl: '',
    releaseName: '',
    releaseNotes: '',
    publishedAt: '',
    checking: false,
    downloading: false,
    downloaded: false,
    installing: false,
    downloadProgress: null,
    error: '',
    autoUpdateSupported: false,
    autoUpdateChannel: 'disabled',
    autoUpdateUnsupportedReason: 'disabled',
    canDownload: false,
    canInstall: false,
  });

  return {
    app_update_get_status: buildDisabledStatus,
    async app_update_check() {
      return buildDisabledStatus();
    },
    async app_update_download() {
      throw new Error('Software updates are disabled in this build.');
    },
    app_update_install() {
      throw new Error('Software updates are disabled in this build.');
    },
    async app_update_open_release_page() {
      return buildDisabledStatus();
    },
  };
}

module.exports = {
  cleanVersion,
  compareVersions,
  createUpdateCommands,
  getAutoUpdateSupport,
};
