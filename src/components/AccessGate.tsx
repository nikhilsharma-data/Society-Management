import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Building2, Clock, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { ALL_56_FLAT_IDS, type AccessRequest } from '../types/society';
import { submitBuildingAccessRequest } from '../lib/societyService';
import { PWAInstallButton } from './PWAInstallButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useLanguage } from '../i18n/LanguageContext';

interface AccessGateProps {
  user: User | null;
  accessRequest: AccessRequest | null;
  isRevoked: boolean;
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

const BUILDING_HERO_IMG = '/src/assets/images/building_hero_facade_1796130096159.jpg';

export const AccessGate: React.FC<AccessGateProps> = ({
  user,
  accessRequest,
  isRevoked,
  signingIn,
  authError,
  onSignIn,
  onSignOut,
}) => {
  const { t } = useLanguage();
  const [name, setName] = useState(user?.displayName || '');
  const [requestedFlatId, setRequestedFlatId] = useState(
    accessRequest?.requestedFlatId || 'A1-101'
  );
  const [memberType, setMemberType] = useState<'owner' | 'tenant'>(
    accessRequest?.memberType || 'owner'
  );
  const [phone, setPhone] = useState(accessRequest?.phone || '');
  const [note, setNote] = useState(accessRequest?.note || '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (name.trim().length < 2) {
      setFormError(t('errEnterName'));
      return;
    }
    if (phone.trim().length < 7) {
      setFormError(t('errEnterPhone'));
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await submitBuildingAccessRequest(user, {
        name,
        requestedFlatId,
        memberType,
        phone,
        note,
        isResubmit: accessRequest?.status === 'rejected',
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col lg:flex-row">
      {/* Left Architectural Visual Panel */}
      <div className="relative lg:w-1/2 xl:w-[55%] min-h-[260px] lg:min-h-screen bg-[#0F4C45] overflow-hidden flex flex-col justify-between p-6 sm:p-10">
        {!imgFailed && (
          <img
            src={BUILDING_HERO_IMG}
            alt="Sai Mansarovar Co-operative Housing Society 56-flat residential building exterior"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/30" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center text-white shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <span className="font-display text-lg font-bold text-white tracking-tight truncate">
              {t('societyShort')}
            </span>
          </div>
          <PWAInstallButton variant="compact" />
        </div>

        <div className="relative z-10 max-w-lg mt-10 lg:mt-0">
          <p className="text-xs font-medium text-[#E5C48B] tracking-wide">
            {t('societyTagline')}
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
            {t('accessHeroTitle')}
          </h1>
          <p className="mt-3 text-sm text-slate-200 leading-relaxed">
            {t('accessHeroDesc')}
          </p>
        </div>
      </div>

      {/* Right Access Panel */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-4">
          {/* Prominent 3-Language Switcher for Elderly Residents */}
          <LanguageSwitcher variant="card" />

          {!user ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
              <div className="w-11 h-11 rounded-xl bg-[#E8F1EF] text-[#0F4C45] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="mt-5 font-display text-xl font-bold text-slate-900">
                {t('signInTitle')}
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                {t('signInDesc')}
              </p>

              {authError && (
                <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                  {authError}
                </p>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="mt-6 w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{signingIn ? t('signingIn') : t('continueGoogle')}</span>
              </button>

              <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between gap-2">
                <span>{t('flatsRangeFoot')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('notPublicFoot')}</span>
              </div>
            </div>
          ) : accessRequest?.status === 'pending' ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <h2 className="mt-5 font-display text-xl font-bold text-slate-900">
                {t('pendingTitle')}
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                {t('pendingDescPrefix')}{' '}
                <strong className="font-mono text-slate-900">
                  {accessRequest.requestedFlatId}
                </strong>{' '}
                {t('pendingDescSuffix')}
              </p>

              <dl className="mt-5 pt-5 border-t border-slate-100 space-y-2.5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">{t('accountLabel')}</dt>
                  <dd className="text-slate-900 font-medium truncate">{user.email}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">{t('requestedFlatLabel')}</dt>
                  <dd className="text-slate-900 font-mono font-semibold">
                    {accessRequest.requestedFlatId}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">{t('roleLabel')}</dt>
                  <dd className="text-slate-900">
                    {accessRequest.memberType === 'tenant'
                      ? t('tenantOption')
                      : t('flatOwnerOption')}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={onSignOut}
                className="mt-6 w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('signOut')}</span>
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {t('requestAccessTitle')}
                </h2>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 min-h-[40px] px-2 cursor-pointer whitespace-nowrap"
                >
                  {t('signOut')}
                </button>
              </div>
              <p className="mt-1.5 text-sm text-slate-600">
                {t('signedInAs')}{' '}
                <span className="font-medium text-slate-900">{user.email}</span>.{' '}
                {t('requestAccessHint')}
              </p>

              {isRevoked && (
                <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                  {t('revokedBanner')}
                </p>
              )}

              {accessRequest?.status === 'rejected' && (
                <p className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  {t('rejectedBanner')}
                </p>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('fullNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('fullNamePlaceholder')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('flatNumberLabel')}
                    </label>
                    <select
                      value={requestedFlatId}
                      onChange={(e) => setRequestedFlatId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
                    >
                      {ALL_56_FLAT_IDS.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {t('residencyTypeLabel')}
                    </label>
                    <select
                      value={memberType}
                      onChange={(e) => setMemberType(e.target.value as 'owner' | 'tenant')}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
                    >
                      <option value="owner">{t('flatOwnerOption')}</option>
                      <option value="tenant">{t('tenantOption')}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('mobileLabel')}
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={20}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {t('noteOptionalLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={t('notePlaceholder')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C45]/25 focus:border-[#0F4C45]"
                  />
                </div>

                {formError && <p className="text-xs text-red-700">{formError}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? t('submittingBtn') : t('submitApprovalBtn')}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
