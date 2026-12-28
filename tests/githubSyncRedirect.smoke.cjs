const assert = require('node:assert/strict');
const http = require('node:http');
const { GithubSyncClient } = require('../electron/backend/githubSyncClient.cjs');

// Use two loopback origins and the actual packaged Electron networking stack.
// A plain fetch mock cannot distinguish an opaque response from an exception.
async function serve(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }),
  };
}

module.exports = async function checkRedirects() {
  const apiRequests = [];
  const assetRequests = [];
  const bytes = Buffer.from('%PDF-1.7\nOffline sample\n%%EOF');
  const sendFile = res => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.end(bytes);
  };
  const files = await serve((req, res) => {
    assetRequests.push({ url: req.url, auth: !!req.headers.authorization });
    sendFile(res);
  });
  let api;
  try {
    api = await serve((req, res) => {
      apiRequests.push({ auth: req.headers.authorization === 'Bearer local-test', accept: req.headers.accept });
      if (req.url.endsWith('/100')) return sendFile(res);
      res.writeHead(302, { Location: files.url + '/file/' + req.url.split('/').at(-1) + '?signature=local' });
      res.end();
    });
    const client = new GithubSyncClient({ owner: 'fixture', repo: 'private', token: 'local-test', apiBase: api.url });
    assert.deepEqual(await client.downloadReleaseAsset(100), bytes);
    assert.deepEqual(await client.downloadReleaseAsset(1), bytes);
    assert.equal(assetRequests[0]?.auth, false, 'Do not forward the API token to another origin');
    for (let i = 2; i <= 40; i += 4) {
      const batch = Array.from({ length: Math.min(4, 41 - i) }, (_, j) => client.downloadReleaseAsset(i + j));
      for (const data of await Promise.all(batch)) assert.deepEqual(data, bytes);
    }
    assert.equal(apiRequests.length, 41, 'Exactly one API request per PDF');
    assert.ok(apiRequests.every(request => request.auth && request.accept === 'application/octet-stream'));
    assert.equal(new Set(assetRequests.map(item => item.url)).size, 40);
    assert.ok(assetRequests.every(request => !request.auth));
    console.log('PASS: Electron direct 200 and 40 cross-origin PDF redirects without forwarding the token.');
  } catch (error) {
    console.error('API requests:', apiRequests.length, 'asset requests:', assetRequests.length);
    throw error;
  } finally {
    await api?.close();
    await files.close();
  }
};
