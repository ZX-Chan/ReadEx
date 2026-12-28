import { useState } from 'react';
import { Check, RotateCcw, Underline, X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import { PENS, penName, savePenNames, type PenNames } from './selectionPens';

export function PenSwatch({ pen }: { pen: string }) {
  return pen === 'underline' ? <Underline size={14} aria-hidden="true" /> :
    <i aria-hidden="true" className="rx-pen-swatch" style={{ backgroundColor: pen }} />;
}

export function PenLegend({ names, onSaved, onClose }: {
  names: PenNames;
  onSaved: (next: PenNames) => void;
  onClose: () => void;
}) {
  const english = useAppLocale() === 'en-US';
  const l = useLocaleText();
  const [draft, setDraft] = useState(names);
  const [failed, setFailed] = useState(false);
  const heading = l('给荧光笔起名', 'Name your pens');
  const tooLong = (text: string) => Array.from(text).length > 16;
  const invalid = Object.values(draft).some(tooLong);
  return (
    <LocalDialog className="rx-desk-dialog rx-pen-legend" label={heading} onDismiss={onClose}>
      <form onSubmit={event => {
        event.preventDefault();
        if (invalid) return;
        try { onSaved(savePenNames(draft)); }
        catch { setFailed(true); }
      }}>
        <header>
          <h2>{heading}</h2>
          <button type="button" onClick={onClose} aria-label={l('取消', 'Cancel')}><X size={16} /></button>
        </header>
        <p>{l('本机所有论文通用。名字不会发给 Buddy 或写进 PDF。',
          'Names apply to all papers on this device. They stay out of prompts and PDF copies.')}</p>
        <div className="rx-pen-rows">
          {PENS.map(({ key, sample }, index) => (
            <label key={key}>
              <PenSwatch pen={key} />
              <span>{penName(key, english)}</span>
              <input data-pen-name={key} data-dialog-focus={!index || undefined} autoComplete="off" maxLength={32}
                placeholder={l('如「' + sample[0] + '」', 'e.g. ' + sample[1])}
                aria-invalid={tooLong(draft[key] ?? '')} value={draft[key] ?? ''}
                onChange={event => { setDraft({ ...draft, [key]: event.target.value }); setFailed(false); }} />
            </label>
          ))}
        </div>
        {(failed || invalid) && <p role="alert">{failed ? l('未能保存，请检查本机存储空间。', 'Could not save. Check local storage.')
          : l('每个名字最多 16 个字。', 'Use at most 16 characters per name.')}</p>}
        <footer>
          <button type="button" data-pen-reset onClick={() => { setDraft({}); setFailed(false); }}>
            <RotateCcw size={13} />{l('还原', 'Reset')}
          </button>
          <button type="button" data-pen-examples onClick={() => {
            setDraft(Object.fromEntries(PENS.map(({ key, sample }) => [key, l(sample[0], sample[1])])));
            setFailed(false);
          }}>{l('填入示例', 'Use examples')}</button>
          <button data-pen-save type="submit" disabled={invalid}><Check size={15} />{l('保存', 'Save')}</button>
        </footer>
      </form>
    </LocalDialog>
  );
}
