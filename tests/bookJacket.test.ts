import test from 'node:test';
import assert from 'node:assert/strict';
import { jacketSize, readJacket } from '../src/features/literature/bookJacket.ts';

test('jacket art stays small and keeps aspect ratio even for tall crops', () => {
  assert.deepEqual(jacketSize(1300, 500), { width: 520, height: 200 });
  assert.deepEqual(jacketSize(400, 1200), { width: 82, height: 246 });
  assert.deepEqual(jacketSize(160, 80), { width: 160, height: 80 });
  assert.deepEqual(jacketSize(1, 1200), { width: 1, height: 246 });
  for (const n of [0, NaN, Infinity, -1]) assert.equal(jacketSize(100, n), null);
});

test('jacket storage retains only a scene name or a local thumbnail with a page', () => {
  const image = 'data:image/webp;base64,UklGRg==';
  assert.deepEqual(readJacket({ scene: 'rain', image, page: 4 }), { scene: 'rain' });
  assert.deepEqual(readJacket({ image, page: 5, paper: 'name', localFile: 'x' }), { image, page: 5 });
  for (const raw of [null, {}, { scene: 'classic' }, { image, page: 0 }, { image, page: .5 },
    { image: 'https://example.org/figure.png', page: 2 }, { image: 'data:image/svg+xml;base64,YQ==', page: 1 },
    { image: 'data:image/png;base64,' + 'A'.repeat(720000), page: 1 }]) {
    assert.equal(readJacket(raw), null);
  }
});
