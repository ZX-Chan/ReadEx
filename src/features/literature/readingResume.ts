import type { PaperHistoryRecord } from '../../types/reader';

export interface DiscussionLink {
  workspaceId: string;
  sessionId: string;
  messageId: string;
  question: string;
  page?: number;
}

export interface PaperResume {
  page?: number;
  openedAt: number;
  answers: number;
  discussion?: DiscussionLink;
}

// Keep only small display records in the library. Do not retain the history
// database, private reasoning or binary attachments alongside the paper list.
export function collectPaperResumes(history: Record<string, PaperHistoryRecord>) {
  const resumes = new Map<string, PaperResume>();
  for (const record of Object.values(history)) {
    const { workspaceId, lastPdfPath, pdfScrollPositions, qaSessions, lastOpenedAt } = record;
    if (!workspaceId.startsWith('native-library:')) continue;
    const position = pdfScrollPositions['local:' + lastPdfPath] ??
      Object.values(pdfScrollPositions).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const resume: PaperResume = { openedAt: lastOpenedAt, answers: 0, page: position?.readingPage ?? position?.page };
    let lastAnswer = -1;
    for (const session of qaSessions) {
      let question = '';
      for (const message of session.messages) {
        if (message.role === 'user') {
          question = message.content.trim();
          continue;
        }
        if (!message.content.trim() || !question) continue;
        resume.answers++;
        if (message.createdAt <= lastAnswer) continue;
        lastAnswer = message.createdAt;
        resume.discussion = {
          workspaceId, sessionId: session.id, messageId: message.id,
          question: question.slice(0, 240), page: message.qaContext?.reading?.page,
        };
      }
    }
    resumes.set(workspaceId.slice('native-library:'.length), resume);
  }
  return resumes;
}
