import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BuddyIndex } from '../reader/buddyIndex';
import { useLocaleText } from '../../i18n/uiLanguage';
import {
  bookmarkKey, inferPdfSections, loadPdfOutline, parseBookmarks,
  type OutlineDocument, type PdfBookmark, type PdfSection,
} from './pdfNavigation';

const BOOKMARK_EVENT = 'readex:pdf-bookmarks';
const noSections: PdfSection[] = [];

export function usePdfSections(pdf: OutlineDocument | null, index: BuddyIndex | undefined, open: boolean) {
  const [loaded, setLoaded] = useState<{ pdf: OutlineDocument; sections: PdfSection[] }>();
  const native = loaded?.pdf === pdf ? loaded?.sections : undefined;
  useEffect(() => {
    if (!pdf || !open || native) return;
    let alive = true;
    void loadPdfOutline(pdf).then(sections => {
      if (alive) setLoaded({ pdf, sections });
    });
    return () => { alive = false; };
  }, [native, open, pdf]);
  const sections = useMemo(() => {
    if (native?.length) return native;
    return open && index ? inferPdfSections(index) : noSections;
  }, [native, index, open]);
  return { sections, inferred: !native?.length, loading: Boolean(pdf && !native) };
}

function readBookmarks(key: string) {
  try {
    return parseBookmarks(window.localStorage.getItem(key));
  } catch {
    return [];
  }
}

export function usePdfBookmarks(documentId: string) {
  const l = useLocaleText();
  const key = bookmarkKey(documentId);
  const [stored, setStored] = useState(() => ({ key, list: readBookmarks(key) }));
  const [feedback, setFeedback] = useState<{ text: string; undo?: PdfBookmark }>();

  useEffect(() => {
    const reload = () => setStored({ key, list: readBookmarks(key) });
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === key) reload();
    };
    const onChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail === key) reload();
    };
    reload();
    setFeedback(undefined);
    window.addEventListener('storage', onStorage);
    window.addEventListener(BOOKMARK_EVENT, onChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(BOOKMARK_EVENT, onChange);
    };
  }, [key]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(undefined), feedback.undo ? 6500 : 2900);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const update = useCallback((bookmark: PdfBookmark, action: 'add' | 'remove' | 'rename') => {
    const { page } = bookmark;
    try {
      // Read on mutation, so updates in another pane aren't silently lost.
      const list = parseBookmarks(window.localStorage.getItem(key));
      const current = list.find(item => item.page === page);
      const next = list.filter(item => item.page !== page);
      if (action === 'rename' && !current || action === 'add' && current) return;
      if (action !== 'remove') next.push({ ...bookmark, label: bookmark.label?.trim().slice(0, 100) || undefined });
      if (next.length) window.localStorage.setItem(key, JSON.stringify(next));
      else window.localStorage.removeItem(key);
      window.dispatchEvent(new CustomEvent(BOOKMARK_EVENT, { detail: key }));
      setFeedback(action === 'remove'
        ? { text: l('已移除第 ' + page + ' 页书签', 'Removed bookmark on p.' + page), undo: current }
        : { text: action === 'rename' ? l('书签已更新', 'Bookmark updated')
          : l('已收藏第 ' + page + ' 页', 'Bookmarked p.' + page) });
    } catch {
      setFeedback({ text: l('无法保存书签，请检查本地存储', 'Could not save bookmarks. Check local storage.') });
    }
  }, [key, l]);

  return { bookmarks: stored.key === key ? stored.list : [], feedback, update };
}
