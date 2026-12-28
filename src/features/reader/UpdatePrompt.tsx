import { useEffect, useState } from 'react';
import { Modal, topModal } from '../../components/ui/Modal';
import { useLocaleText } from '../../i18n/uiLanguage';
import { type AppUpdateStatus, useUpdateReminders } from '../../services/appUpdate';
import { UpdateOffer } from './readerPreferencesUpdateCard';

const SEEN = 'readex-update-seen';
let seen = '';
try { seen = window.sessionStorage.getItem(SEEN) || ''; } catch { /* In memory only. */ }

export function UpdatePrompt({ status, requested, onClose }: {
  status: AppUpdateStatus;
  requested: boolean;
  onClose: () => void;
}) {
  const enabled = useUpdateReminders();
  const l = useLocaleText();
  const [open, setOpen] = useState(false);
  const { offer, latestVersion } = status;
  useEffect(() => {
    if (!requested && (!offer || !enabled || seen === latestVersion)) return;
    let timer: number | undefined;
    function present() {
      const inSettings = document.querySelector('[data-update-card]');
      if (!requested && !inSettings && (topModal() || document.querySelector('dialog[open], .paperquay-settings') ||
        document.activeElement?.matches('textarea, input:not([type=checkbox]), [contenteditable=true]'))) {
        // Never cover a confirmation or interrupt typing with a new keyboard target.
        timer = window.setTimeout(present, 1500);
        return;
      }
      seen = latestVersion;
      try { window.sessionStorage.setItem(SEEN, seen); } catch { /* In memory only. */ }
      if (!inSettings) setOpen(true);
    }
    present();
    return () => window.clearTimeout(timer);
  }, [enabled, requested, offer, latestVersion]);

  const dismiss = () => {
    if (status.saving || status.installing) return;
    setOpen(false);
    onClose();
  };
  return (
    <Modal open={open} onClose={dismiss} ariaLabel={l('软件更新', 'Software update')}
      panelClassName="max-w-[440px] max-h-[calc(100vh-32px)] overflow-y-auto text-pq-base">
      <UpdateOffer status={status} dismiss={dismiss} />
    </Modal>
  );
}
