import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useLanguage } from '../i18n/LanguageContext';

interface OfflineIndicatorProps {
  lastSyncedAt?: string | null;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lastSyncedAt }) => {
  const isOnline = useOnlineStatus();
  const { t } = useLanguage();

  if (isOnline) return null;

  const formattedSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-4 right-4 sm:right-auto z-50 flex items-start gap-2.5 rounded-xl bg-amber-800 px-4 py-2.5 text-xs font-medium text-white shadow-lg max-w-md"
    >
      <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="space-y-0.5">
        <p>{t('offlineBanner')}</p>
        <p className="text-[11px] text-amber-100">
          {formattedSync
            ? `Last synced at ${formattedSync}. Financial submissions and approvals are paused until reconnected.`
            : 'Offline mode: Financial submissions, approvals, and live balance verification are paused until reconnected.'}
        </p>
      </div>
    </div>
  );
};

