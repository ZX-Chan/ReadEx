import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Trash2, X } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { useLocaleText } from '../../i18n/uiLanguage';
import {
  MAX_QUESTION_LENGTH, MAX_QUESTION_QUOTE, planQuestionPair, sameQuote, validQuestionQuote,
  type QuestionQuote, type ReadingQuestion,
} from './buddyQuestions';
import type { useReadingQuestions } from './useReadingQuestions';
import './readingQuestions.css';

type Stage = 'compose' | 'attach' | 'list' | 'detail' | 'preview';

export function ReadingQuestions({ book, model, busy, lens, systemPrompt, onJump, onSend, onConfigure, onStatus }: {
  book: ReturnType<typeof useReadingQuestions>;
  model?: string;
  busy: boolean;
  lens: string;
  systemPrompt: string;
  onJump: (quote: QuestionQuote) => void;
  onSend: (pair: ReturnType<typeof planQuestionPair>) => void;
  onConfigure: () => void;
  onStatus: (message: string) => void;
}) {
  const l = useLocaleText();
  const { items, entry, close } = book;
  const source = entry?.source;
  const [stage, setStage] = useState<Stage>(source ? 'compose' : entry?.clue ? 'detail' : 'list');
  const [id, setId] = useState(entry?.clue?.id);
  const [text, setText] = useState('');
  const [failure, setFailure] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedClue, setSavedClue] = useState(false);
  const item = items.find(q => q.id === id);
  const pending = items.filter(q => !q.solved);
  const possible = item && !item.solved && entry?.clue?.id === item.id ? entry.clue.quote : undefined;
  const clue = (!savedClue && possible) || item?.clue;
  const first = item?.source ?? source;
  const composing = stage === 'compose';
  const preview = stage === 'preview';
  const valid = !!text.trim() && text.length <= MAX_QUESTION_LENGTH;
  const pair = preview && item && clue && valid && !sameQuote(item.source, clue)
    ? planQuestionPair(item, clue, text, { systemPrompt, lens }) : undefined;
  const update = (next: ReadingQuestion | null) => {
    const result = next ? items.some(q => q.id === next.id) ? items.map(q => q.id === next.id ? next : q) : [next, ...items]
      : items.filter(q => q.id !== id);
    const ok = book.save(result);
    setFailure(!ok);
    return ok;
  };
  const submit = () => {
    if (!first || !validQuestionQuote(first) || !valid) return;
    const next = item ? { ...item, question: text.trim() } :
      { id: crypto.randomUUID(), source: first, question: text.trim(), createdAt: Date.now() };
    if (!update(next)) return;
    if (item) setStage('detail');
    else {
      onStatus(l('已保存问题，遇到线索时会在 Buddy 中提示。', 'Question saved. Look for a clue in Buddy as you read.'));
      close();
    }
  };
  const back = () => {
    setFailure(false);
    setConfirmDelete(false);
    if (preview || (composing && item)) setStage('detail');
    else if (stage === 'attach') setStage('compose');
    else { setStage('list'); setId(undefined); setSavedClue(false); }
  };
  const choose = (q: ReadingQuestion) => {
    if (stage === 'attach' && source) {
      if (sameQuote(source, q.source) || !update({ ...q, clue: source })) return;
      setSavedClue(true);
    }
    setId(q.id);
    setStage('detail');
  };
  const title = composing ? item ? l('编辑问题', 'Edit question') : l('留个问题', 'Ask later')
    : stage === 'attach' ? l('给哪条问题补充线索？', 'Choose a question')
    : preview ? l('只问这两处', 'Ask about these two quotes')
    : l('本文的问题', 'Reading questions');
  const quote = (value: QuestionQuote, label: string) => (
    <div className="rx-question-quote">
      <button type="button" onClick={() => { close(); onJump(value); }}>
        {label} · {l(`第 ${value.page} 页`, `p.${value.page}`)} <ArrowUpRight size={13} />
      </button>
      <blockquote tabIndex={value.text.length > 240 ? 0 : undefined}>{value.text}</blockquote>
    </div>
  );
  const row = (q: ReadingQuestion) => {
    const duplicate = stage === 'attach' && source && sameQuote(source, q.source);
    return <button type="button" className="rx-question-row" key={q.id} disabled={duplicate} onClick={() => choose(q)}>
      <span>p.{q.source.page}</span><b>{q.question}</b>
      {duplicate ? <small>{l('同一处', 'Same text')}</small>
        : q.clue && <small>{stage === 'attach' ? l('替换线索', 'Replace clue') : l('有线索', 'Clue')}</small>}
      <ChevronRight size={14} />
    </button>;
  };
  return <Modal open onClose={close} ariaLabel={title} panelClassName="rx-question-dialog">
    <header>
      {(stage === 'detail' || stage === 'attach' || preview || (composing && item)) && (
        <button type="button" className="pq-icon-button" onClick={back} aria-label={l('返回', 'Back')}><ArrowLeft size={16} /></button>)}
      <h2>{title}</h2>
      <button type="button" className="pq-icon-button" onClick={close} aria-label={l('关闭', 'Close')}><X size={16} /></button>
    </header>
    <main>
      {stage === 'list' || stage === 'attach' ? <>
        {stage === 'attach' && source && quote(source, l('新线索', 'New clue'))}
        <p>{pending.length ? l(`${pending.length} 个待解问题`, `${pending.length} open`)
          : l('在 PDF 里划一句话，选「留个问题」。', 'Select a sentence in the PDF and choose Ask later.')}</p>
        <div>{pending.map(row)}</div>
        {stage === 'list' && items.length > pending.length && <details>
          <summary>{l('已解决', 'Solved')} · {items.length - pending.length}</summary>
          {items.filter(q => q.solved).map(row)}
        </details>}
      </> : <>
        {item && !composing && !preview && <h3>{item.question}</h3>}
        {first && quote(first, l('原句', 'Original'))}
        {!composing && clue && <>
          {quote(clue, clue === possible ? l('这里可能有线索', 'Possible clue') : l('已存线索', 'Saved clue'))}
          {!preview && possible && clue === possible && (!item?.clue || !sameQuote(item.clue, possible)) &&
            <div className="rx-question-actions">
              {item?.clue && <button type="button" onClick={() => setSavedClue(true)}>{l('看已存线索', 'See saved clue')}</button>}
              <button type="button" onClick={() => { if (item && update({ ...item, clue })) setSavedClue(true); }}>
                {item?.clue ? l('替换已存线索', 'Replace saved clue') : l('保存线索', 'Keep clue')}
              </button>
            </div>}
        </>}
        {stage === 'detail' && item && !clue && !item.solved && <p>
          {l('读到相关图表或术语时，Buddy 会提示。也可以选中另一句，再点「留个问题 → 作为线索」。',
            'Look for related figures or terms as you read, or select another sentence and choose Ask later → Add as clue.')}
        </p>}
        {(composing || preview) && <>
          <textarea value={text} onChange={e => setText(e.target.value)} maxLength={MAX_QUESTION_LENGTH}
            rows={2} autoFocus placeholder={l('想带着什么问题往下读？', 'What would you like to find out?')}
            aria-label={l('问题', 'Question')}
            onKeyDown={e => {
              if (composing && e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }} />
          {preview ? <>
            <p>{l('只发送上面两段文字和问题，不带全文、图片、历史或输入框中的草稿。', 'Only these quotes and your question. No full paper, images, history or current draft.')}</p>
            <strong>{model || l('尚未选择模型', 'No model selected')}{pair && ` · ≈ ${pair.reading.estimatedInput.toLocaleString()} tokens`}</strong>
          </> : first && !validQuestionQuote(first)
            ? <p role="alert">{l(`选段过长，请重新选择不超过 ${MAX_QUESTION_QUOTE} 个字符的原文。`, `Select up to ${MAX_QUESTION_QUOTE} characters.`)}</p>
            : <p>{l('保存在本机，阅读时在本地找线索。', 'Stored and matched on this device.')} · Ctrl + Enter</p>}
        </>}
        {stage === 'detail' && item && <div className="rx-question-actions">
          <button type="button" onClick={() => { setText(item.question); setStage('compose'); setConfirmDelete(false); }}>
            {l('编辑问题', 'Edit')}
          </button>
          <button type="button" onClick={() => {
            if (!confirmDelete) setConfirmDelete(true);
            else if (update(null)) back();
          }}><Trash2 size={13} />{confirmDelete ? l('确认删除', 'Confirm delete') : l('删除', 'Delete')}</button>
        </div>}
      </>}
      {failure && <p role="alert">{l('保存失败。请检查本机空间，或重新打开查看最新记录。', 'Could not save. Check local storage or reopen to see the latest changes.')}</p>}
    </main>
    <footer>
      {composing ? <>
        {!item && pending.length > 0 && validQuestionQuote(source) &&
          <button type="button" className="pq-button" onClick={() => setStage('attach')}>{l('作为线索', 'Add as clue')}</button>}
        <button type="button" className="pq-button-primary" data-save-question onClick={submit}
          disabled={!first || !validQuestionQuote(first) || !valid}>{l('保存问题', 'Save question')}</button>
      </> : preview ? <>
        {model ? <button type="button" className="pq-button-primary" data-send-pair disabled={busy || !pair}
          onClick={() => { if (pair) onSend(pair); }}>{busy ? l('等回复完成', 'Waiting for reply') : l('发送给 Buddy', 'Send to Buddy')}</button>
          : <button type="button" className="pq-button-primary" onClick={onConfigure}>{l('配置模型', 'Configure model')}</button>}
      </> : stage === 'detail' && item ? <>
        <button type="button" className="pq-button" data-solve-question onClick={() => {
          if (update({ ...item, solved: !item.solved })) {
            onStatus(item.solved ? l('问题已重新打开', 'Question reopened') : l('这个问题已解决', 'Question solved'));
            close();
          }
        }}><Check size={14} />{item.solved ? l('重新打开', 'Reopen') : l('标记解决', 'Mark solved')}</button>
        {clue && <button type="button" className="pq-button-primary" data-preview-pair
          onClick={() => { setStage('preview'); setText(item.question); setConfirmDelete(false); }}>
          {l('只问这两处', 'Ask about both')}</button>}
      </> : <span>{l('仅保存在本机', 'Stored on this device')}</span>}
    </footer>
  </Modal>;
}
