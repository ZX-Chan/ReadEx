import { useEffect, useState } from 'react';
import { LocalDialog } from '../../components/LocalDialog';
import { useLocaleText } from '../../i18n/uiLanguage';
import { BuddyOrganizeDialog, type OrganizeTarget } from '../agent/BuddyOrganizeDialog';
import { blankAction, parseBuddyAction } from '../agent/buddyActions';
import { LIBRARY_PREFIX, SLIP_LIMIT } from '../desk/readingDesk';
import { useReadingDesk } from '../desk/useReadingDesk';
import { saveWithFeedback } from '../desk/DeskFeedback';
import { SlipEditor } from '../desk/ReadingSlip';

export function useBuddyActions({ input, workspaceId, title, page, pageCount, onJump, onInput, onSubmit }: {
  input: string; workspaceId: string; title: string; page: number; pageCount?: number;
  onJump?: (page: number) => void; onInput: (text: string) => void; onSubmit: (text: string) => void;
}) {
  const l = useLocaleText();
  const paperId = workspaceId.startsWith(LIBRARY_PREFIX) ? workspaceId.slice(LIBRARY_PREFIX.length) : '';
  const [target, setTarget] = useState<OrganizeTarget>();
  const [slip, setSlip] = useState<{ page: number; thought: string; command: string; workspaceId: string }>();
  const [problem, setProblem] = useState('');
  const saved = useReadingDesk(state => state.slips.find(s => s.workspaceId === workspaceId));
  const action = parseBuddyAction(input);
  useEffect(() => { setProblem(''); }, [workspaceId, input]);
  useEffect(() => { setTarget(undefined); setSlip(undefined); }, [workspaceId]);
  const open = paperId ? () => setTarget({ ids: [paperId], action: blankAction }) : undefined;

  function submit(text: string) {
    const next = parseBuddyAction(text);
    if (!next) return onSubmit(text);
    if (next.kind === 'jump') {
      if (!onJump || !pageCount) return setProblem(l('请等待 PDF 加载', 'Wait for the PDF to load'));
      if (next.page < 1 || next.page > pageCount) return setProblem(l('页码应在 1 到 ' + pageCount + ' 之间', 'Choose a page from 1 to ' + pageCount));
      onInput('');
      onJump(next.page);
      return;
    }
    if (next.kind === 'slip') {
      if (!workspaceId || !page) return setProblem(l('请先打开论文', 'Open a paper first'));
      if (next.thought.length > SLIP_LIMIT) return setProblem(l('便签最多 320 字', 'Use up to 320 characters'));
      setSlip({ thought: next.thought, workspaceId, page, command: text });
      return;
    }
    if (!paperId) return setProblem(l('请先将这篇论文加入文库', 'Add this paper to your library first'));
    if (next.kind === 'enqueue') {
      if (useReadingDesk.getState().queue.includes(paperId)) return setProblem(l('本文已在稍后读里', 'Already in your reading list'));
      if (!saveWithFeedback({ kind: 'enqueue', ids: [paperId] })) return setProblem(l('保存失败，请检查本机存储', 'Could not save. Check local storage.'));
      onInput('');
      return;
    }
    setTarget({ ids: [paperId], action: next, command: text });
  }

  const hint = action?.kind === 'organize' ? l('预览本文整理', 'Preview changes')
    : action?.kind === 'slip' ? l('预览续读便签', 'Preview reminder')
    : action?.kind === 'jump' ? l('跳到第 ' + action.page + ' 页', 'Go to page ' + action.page)
    : l('加入稍后读', 'Add to reading list');

  return {
    local: !!action, submit, open,
    notice: action && <div className="rx-buddy-action" data-local-action role={problem ? 'alert' : 'status'}>
      {problem || hint + l(' · 本机操作，不调用模型', ' · Local, no model call')}
    </div>,
    dialog: target && target.ids[0] === paperId
      ? <BuddyOrganizeDialog target={target} onClose={() => setTarget(undefined)}
          onApplied={() => { if (target.command === input) onInput(''); }} />
      : slip && slip.workspaceId === workspaceId && (
        <LocalDialog label={l('续读便签', 'Reading reminder')} className="rx-desk-dialog rx-slip-dialog" onDismiss={() => setSlip(undefined)}>
          <SlipEditor workspaceId={workspaceId} title={title} page={slip.page} onJump={p => onJump?.(p)}
            saved={saved} suggested={slip.thought} close={() => setSlip(undefined)}
            onSaved={() => { if (input === slip.command) onInput(''); }} />
        </LocalDialog>
      ),
  };
}
