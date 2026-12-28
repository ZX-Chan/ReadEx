import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { paperAcronyms, matchAcronym } from '../src/features/reader/paperAcronyms.ts';

const read = (text: string) => paperAcronyms(buildBuddyIndex(text));

test('pair only explicit printed names, including reverse order and bilingual brackets', () => {
  const results = read('# Page 1\nRAG is popular. Our retrieval-augmented\ngeneration (RAG) system.\n' +
    'One more type is IoU (Intersection over Union).\n' +
    '# Page 3\n大语言模型（Large Language Model，LLM）会产生偏差。\n' +
    'We test chain of thought (CoT), another Chain of Thought (CoT) system.\n' +
    '# Page 6\nBidirectional Encoder Representations from Transformers (BERT).\n' +
    'Use a Generative Pre-trained Transformer (GPT) and a Support Vector Machine (SVM).');
  assert.deepEqual(results.map(r => [r.short,r.long,r.page]), [
    ['RAG','retrieval-augmented generation',1], ['IoU','Intersection over Union',1],
    ['LLM','Large Language Model',3], ['CoT','chain of thought',3],
    ['BERT','Bidirectional Encoder Representations from Transformers',6],
    ['GPT','Generative Pre-trained Transformer',6], ['SVM','Support Vector Machine',6],
  ]);
  assert.equal(results[0].quote, 'retrieval-augmented generation (RAG)');
  assert.equal(results[1].quote, 'IoU (Intersection over Union)');
  assert.equal(matchAcronym(results[2], ' LLM '), true);
  assert.equal(matchAcronym(results[2], 'large LANGUAGE model'), true);
  assert.equal(matchAcronym(results[2], 'LL'), false);
  assert.equal(matchAcronym(results[2], 'llm'), false);
});

test('plural and hyphenated names can wrap lines without inventing a singular form', () => {
  const list = read('Large language models (LLMs). A retrieval-\naugmented generation (RAG) system.');
  assert.deepEqual(list.map(r => r.short), ['LLMs','RAG']);
  assert.equal(matchAcronym(list[0], 'LLM'), false);
  assert.equal(list[1].long, 'retrieval-augmented generation');
});

test('a spelling with two distinct expansions keeps both and their own first page', () => {
  const doc = buildBuddyIndex('# Page 3\nWe study Focused Search Experiments (FSE).\n' +
    '# Page 4\nFull Sentence Extraction (FSE). Focused search experiments (FSE).');
  const rows = paperAcronyms(doc);
  assert.deepEqual(rows.map(row => [row.long, row.page]), [
    ['Focused Search Experiments', 3], ['Full Sentence Extraction', 4],
  ]);
  assert.equal(paperAcronyms(doc),rows);
  assert.equal(read('No full name here. FSE is a system.').length,0);
});

test('a common abbreviation, numerical reference, partial match or paper boundary is not evidence', () => {
  for (const sample of [
    'RAG is often used.', 'CNN (a strong model)', 'Another method (e.g., CNN)',
    'random agents and games (RAM)', 'Model results (MR, 2023)', 'One measurement (1.2)',
    'We match each word (MW)', 'Our tests (our)', 'Large Language. Model (LLM)',
    'A B (AB)', 'search engine (SE with a missing closed bracket',
    'Language\n\nModel (LM)', '# Page 1\nLanguage\n# Page 2\nModel (LM)',
    'Linguistic patterns (LP; see Figure 8)', 'Two numbers (N)', 'and the (AT)',
    'Some LLM (Language Model)', 'This says the same thing (SST)', 'Distribution shifts (DSS)',
  ]) assert.deepEqual(read(sample),[],sample);
});
