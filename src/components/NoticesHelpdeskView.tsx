import React, { useState } from 'react';
import { Check, Megaphone, Pin, Plus, Trash2, Wrench, X } from 'lucide-react';
import {
  ALL_56_FLAT_IDS,
  type Complaint,
  type ComplaintCategory,
  type ComplaintStatus,
  type Notice,
  type NoticeBoardItem,
  type NoticeCategory,
} from '../types/society';
import {
  createFacilityComplaint,
  deleteBuildingNotice,
  publishBuildingNotice,
  toggleNoticePinned,
  updateFacilityComplaintAdmin,
} from '../lib/societyService';
import { useLanguage } from '../i18n/LanguageContext';
import {
  getComplaintCategoryLabel,
  getComplaintStatusLabel,
  getNoticeCategoryLabel,
} from '../i18n/translations';

interface NoticesHelpdeskViewProps {
  isAdmin: boolean;
  canApprove: boolean;
  canApproveGovernance?: boolean;
  userUid: string;
  userName: string;
  memberFlatId: string | null;
  noticesAdmin: Notice[];
  noticeBoardItems: NoticeBoardItem[];
  complaints: Complaint[];
  committeeUids: string[];
}

export const NoticesHelpdeskView: React.FC<NoticesHelpdeskViewProps> = ({
  isAdmin,
  canApprove,
  canApproveGovernance,
  userUid,
  userName,
  memberFlatId,
  noticesAdmin,
  noticeBoardItems,
  complaints,
  committeeUids,
}) => {
  const allowDeleteNotice = canApproveGovernance ?? canApprove;
  const { lang, t } = useLanguage();
  const [subTab, setSubTab] = useState<'notices' | 'complaints'>('notices');

  // Notice Form
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<NoticeCategory>('General');
  const [noticePinned, setNoticePinned] = useState(false);
  const [postingNotice, setPostingNotice] = useState(false);

  // Complaint Form
  const [showComplaintForm, setShowComplaintForm] = useState(false);
  const [compFlatId, setCompFlatId] = useState(memberFlatId || 'A1-101');
  const [compCategory, setCompCategory] = useState<ComplaintCategory>('Plumbing');
  const [compTitle, setCompTitle] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [submittingComp, setSubmittingComp] = useState(false);

  // Admin Complaint Update / Approval inline state
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<ComplaintStatus>('in_progress');
  const [editRemarks, setEditRemarks] = useState('');
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [busyCompId, setBusyCompId] = useState<string | null>(null);

  const handlePostNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeBody.trim()) return;
    setPostingNotice(true);
    try {
      await publishBuildingNotice(
        {
          title: noticeTitle,
          body: noticeBody,
          category: noticeCategory,
          pinned: noticePinned,
          authorUid: userUid,
          authorName: userName,
          committeeUids,
        },
        noticesAdmin
      );
      setNoticeTitle('');
      setNoticeBody('');
      setNoticePinned(false);
      setShowNoticeForm(false);
    } finally {
      setPostingNotice(false);
    }
  };

  const handleCreateComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compTitle.trim() || !compDesc.trim()) return;
    setSubmittingComp(true);
    try {
      await createFacilityComplaint({
        flatId: isAdmin ? compFlatId : memberFlatId || 'A1-101',
        residentUid: userUid,
        residentName: userName,
        category: compCategory,
        title: compTitle,
        description: compDesc,
        committeeUids,
        isCommitteeStaff: isAdmin,
      });
      setCompTitle('');
      setCompDesc('');
      setShowComplaintForm(false);
    } finally {
      setSubmittingComp(false);
    }
  };

  const handleSaveComplaintUpdate = async (compId: string) => {
    setBusyCompId(compId);
    try {
      await updateFacilityComplaintAdmin(compId, editStatus, editRemarks);
      setEditingCompId(null);
    } finally {
      setBusyCompId(null);
    }
  };

  const handleApproveOrRejectTicket = async (
    compId: string,
    decision: 'open' | 'rejected'
  ) => {
    setBusyCompId(compId);
    try {
      await updateFacilityComplaintAdmin(compId, decision, approvalNotes[compId] || '');
      setApprovalNotes((prev) => {
        const next = { ...prev };
        delete next[compId];
        return next;
      });
    } finally {
      setBusyCompId(null);
    }
  };

  const sortedAdminNotices = [...noticesAdmin].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
  });

  const sortedComplaints = [...complaints].sort(
    (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
  );

  const activeTicketCount = complaints.filter(
    (c) => c.status !== 'resolved' && c.status !== 'rejected'
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            {t('noticesHelpdeskTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t('noticesHelpdeskSub')}</p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setSubTab('notices')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === 'notices' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>{t('noticeBoardTitle')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('complaints')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              subTab === 'complaints' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>
              {t('helpdeskTab')} ({activeTicketCount})
            </span>
          </button>
        </div>
      </div>

      {subTab === 'notices' ? (
        <div className="space-y-4">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowNoticeForm((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{showNoticeForm ? t('cancelBtn') : t('publishNoticeBtn')}</span>
              </button>
            </div>
          )}

          {showNoticeForm && isAdmin && (
            <form
              onSubmit={handlePostNotice}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('noticeHeadlineLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    placeholder="e.g., Lift AMC Servicing on Thursday"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('categoryLabel')}
                  </label>
                  <select
                    value={noticeCategory}
                    onChange={(e) => setNoticeCategory(e.target.value as NoticeCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  >
                    {(['General', 'Maintenance', 'Water & Power', 'Meeting', 'Urgent'] as const).map(
                      (cat) => (
                        <option key={cat} value={cat}>
                          {getNoticeCategoryLabel(cat, lang)}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('noticeDetailsLabel')}
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={2000}
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noticePinned}
                    onChange={(e) => setNoticePinned(e.target.checked)}
                    className="w-4 h-4 accent-[#0F4C45]"
                  />
                  <span>{t('pinNoticeLabel')}</span>
                </label>
                <button
                  type="submit"
                  disabled={postingNotice}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {postingNotice ? t('publishingBtn') : t('publishCircularBtn')}
                </button>
              </div>
            </form>
          )}

          {/* Notices List */}
          {isAdmin ? (
            sortedAdminNotices.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                {t('noNoticesYet')}
              </div>
            ) : (
              <div className="space-y-3">
                {sortedAdminNotices.map((notice) => (
                  <article
                    key={notice.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          <span
                            className={
                              notice.category === 'Urgent'
                                ? 'text-red-700 font-semibold'
                                : 'text-[#0F4C45] font-medium'
                            }
                          >
                            {getNoticeCategoryLabel(notice.category, lang)}
                          </span>
                          {notice.pinned ? ` · ${t('pinnedLabel')}` : ''} · {notice.authorName}
                        </p>
                        <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                          {notice.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleNoticePinned(notice, noticesAdmin)}
                          aria-label={notice.pinned ? 'Unpin notice' : 'Pin notice'}
                          className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-slate-100 cursor-pointer ${
                            notice.pinned ? 'text-[#0F4C45]' : 'text-slate-400'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        {allowDeleteNotice && (
                          <button
                            type="button"
                            onClick={() => deleteBuildingNotice(notice.id, noticesAdmin)}
                            aria-label="Delete notice"
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                      {notice.body}
                    </p>
                  </article>
                ))}
              </div>
            )
          ) : noticeBoardItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              {t('noNoticesYet')}
            </div>
          ) : (
            <div className="space-y-3">
              {noticeBoardItems.map((notice) => (
                <article
                  key={notice.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2"
                >
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-[#0F4C45]">
                      {getNoticeCategoryLabel(notice.category, lang)}
                    </span>
                    {notice.pinned ? ` · ${t('pinnedLabel')}` : ''} · {notice.authorName}
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {notice.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                    {notice.body}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Complaints / Maintenance Helpdesk Tab */
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowComplaintForm((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{showComplaintForm ? t('cancelBtn') : t('logIssueBtn')}</span>
            </button>
          </div>

          {showComplaintForm && (
            <form
              onSubmit={handleCreateComplaint}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              {!isAdmin && (
                <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  {t('complaintPendingApprovalNote')}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('flatNumberLabel')}
                  </label>
                  {isAdmin ? (
                    <select
                      value={compFlatId}
                      onChange={(e) => setCompFlatId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900"
                    >
                      {ALL_56_FLAT_IDS.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      disabled
                      value={memberFlatId || ''}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-900"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('categoryLabel')}
                  </label>
                  <select
                    value={compCategory}
                    onChange={(e) => setCompCategory(e.target.value as ComplaintCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
                  >
                    {(
                      [
                        'Plumbing',
                        'Electrical',
                        'Lift',
                        'Security',
                        'Housekeeping',
                        'Parking',
                        'Other',
                      ] as const
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {getComplaintCategoryLabel(cat, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('issueSummaryLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={compTitle}
                  onChange={(e) => setCompTitle(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('descriptionLabel')}
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={1000}
                  value={compDesc}
                  onChange={(e) => setCompDesc(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={submittingComp}
                className="min-h-[44px] px-5 rounded-xl bg-[#0F4C45] text-white text-sm font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {submittingComp ? t('submittingBtn') : t('submitTicketBtn')}
              </button>
            </form>
          )}

          {sortedComplaints.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              {t('noTicketsMsg')}
            </div>
          ) : (
            <div className="space-y-3">
              {sortedComplaints.map((comp) => {
                const isPendingApproval = comp.status === 'pending_approval';
                const canAccountantUpdate =
                  isAdmin &&
                  !allowDeleteNotice &&
                  (comp.status === 'open' || comp.status === 'in_progress');
                const canShowUpdateControl =
                  !isPendingApproval && (allowDeleteNotice || canAccountantUpdate);

                return (
                  <div
                    key={comp.id}
                    className={`bg-white border rounded-2xl p-5 space-y-2.5 ${
                      isPendingApproval ? 'border-amber-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono font-bold text-slate-900">{comp.flatId}</span>{' '}
                          · {getComplaintCategoryLabel(comp.category, lang)} · {comp.residentName}
                        </p>
                        <h3 className="mt-1 font-display text-sm sm:text-base font-bold text-slate-900">
                          {comp.title}
                        </h3>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          comp.status === 'resolved'
                            ? 'text-emerald-700'
                            : comp.status === 'rejected'
                            ? 'text-slate-500'
                            : comp.status === 'pending_approval' || comp.status === 'in_progress'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {getComplaintStatusLabel(comp.status, lang)}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{comp.description}</p>

                    {comp.adminRemarks && (
                      <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                        <span className="font-semibold">{t('committeeUpdateLabel')}:</span>{' '}
                        {comp.adminRemarks}
                      </p>
                    )}

                    {/* Approval Workflow for Pending Resident Tickets */}
                    {isPendingApproval && isAdmin && (
                      <div className="pt-2 border-t border-amber-100 space-y-2.5">
                        {allowDeleteNotice ? (
                          <>
                            <input
                              type="text"
                              maxLength={500}
                              value={approvalNotes[comp.id] || ''}
                              onChange={(e) =>
                                setApprovalNotes((prev) => ({
                                  ...prev,
                                  [comp.id]: e.target.value,
                                }))
                              }
                              placeholder={t('reviewNotePlaceholder')}
                              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyCompId === comp.id}
                                onClick={() => handleApproveOrRejectTicket(comp.id, 'open')}
                                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold hover:bg-[#0A3732] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{t('approveTicketBtn')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyCompId === comp.id}
                                onClick={() => handleApproveOrRejectTicket(comp.id, 'rejected')}
                                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>{t('rejectTicketBtn')}</span>
                              </button>
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-amber-800">{t('approverOnlyHint')}</p>
                        )}
                      </div>
                    )}

                    {/* Regular Update Controls for Approved Tickets */}
                    {canShowUpdateControl && (
                      <div className="pt-2">
                        {editingCompId === comp.id ? (
                          <div className="space-y-2.5 pt-2 border-t border-slate-100">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <select
                                value={editStatus}
                                onChange={(e) => setEditStatus(e.target.value as ComplaintStatus)}
                                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900"
                              >
                                <option value="open">
                                  {getComplaintStatusLabel('open', lang)}
                                </option>
                                <option value="in_progress">
                                  {getComplaintStatusLabel('in_progress', lang)}
                                </option>
                                <option value="resolved">
                                  {getComplaintStatusLabel('resolved', lang)}
                                </option>
                                {allowDeleteNotice && (
                                  <option value="rejected">
                                    {getComplaintStatusLabel('rejected', lang)}
                                  </option>
                                )}
                              </select>
                              <input
                                type="text"
                                maxLength={500}
                                value={editRemarks}
                                onChange={(e) => setEditRemarks(e.target.value)}
                                className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyCompId === comp.id}
                                onClick={() => handleSaveComplaintUpdate(comp.id)}
                                className="min-h-[38px] px-4 rounded-xl bg-[#0F4C45] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                              >
                                {t('saveUpdateBtn')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCompId(null)}
                                className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs text-slate-600 cursor-pointer"
                              >
                                {t('cancelBtn')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCompId(comp.id);
                              setEditStatus(
                                comp.status === 'rejected' && !allowDeleteNotice ? 'open' : comp.status
                              );
                              setEditRemarks(comp.adminRemarks);
                            }}
                            className="text-xs font-semibold text-[#0F4C45] hover:underline cursor-pointer"
                          >
                            {t('updateStatusRemarks')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
