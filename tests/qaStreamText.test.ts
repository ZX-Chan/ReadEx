import test from 'node:test';
import assert from 'node:assert/strict';
import { createQaStreamText } from '../src/services/qaStreamText.ts';

test('stream text renders the first fragment immediately and combines later bursts losslessly', () => {
  const deltas: string[] = [];
  const text = createQaStreamText({
    onDelta: (delta, full) => {
      deltas.push(delta);
      assert.equal(full, deltas.join('').trim());
    },
  });
  text.append('delta', '先看 ');
  assert.deepEqual(deltas, ['先看 ']);
  const chunks = Array.from({ length: 2000 }, (_, i) => '段落 ' + i + '\n');
  for (const chunk of chunks) text.append('delta', chunk);
  assert.equal(text.flush(), ('先看 ' + chunks.join('')).trim());
  assert.ok(deltas.length < chunks.length / 4);
  const count = deltas.length;
  text.flush();
  assert.equal(deltas.length, count);
});

test('short interrupted answers retain partial output independently of reasoning', () => {
  const reasoning: string[] = [];
  const answers: string[] = [];
  const text = createQaStreamText({
    onDelta: (_, answer) => answers.push(answer),
    onReasoningDelta: (_, full) => reasoning.push(full),
  });
  text.append('reasoning_delta', 'A');
  text.append('reasoning_delta', 'B');
  text.append('delta', '<think>internal');
  text.append('delta', '</think>引用');
  text.append('delta', ' [[p.4|position prior]]');
  assert.equal(text.flush(), '引用 [[p.4|position prior]]');
  assert.equal(reasoning.at(-1), 'AB');
  assert.equal(answers.at(-1), '引用 [[p.4|position prior]]');
  assert.ok(answers.every(answer => !answer.includes('internal')));
});
