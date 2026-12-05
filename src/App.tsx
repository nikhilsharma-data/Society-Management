import React, { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  Building2,
  Home,
  LayoutGrid,
  LogOut,
  Megaphone,
  ReceiptIndianRupee,
  Settings,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  clearDummyDataAndStartFresh,
  initializeSaiMansarovarSociety,
  wipeLegacySocietyData,
} from './lib/seedData';
import {
  buildArrearsReminderMessage,
  buildBillReminderMessage,
  buildReceiptShareMessage,
} from './lib/whatsapp';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_SOCIETY_SHORT,
  canApproveFinanceRole,
  canApproveGovernanceRole,
  getCurrentBillingMonth,
  mergeBuildingConfigs,
  type AccessRequest,
  type AdminRecord,
  type ArchiveRecord,
  type AuditLogEntry,
  type BuildingConfig,
  type BuildingDirectory,
  type BuildingMember,
  type BuildingPrivateConfig,
  type BuildingPublicConfig,
  type BuildingSummary,
  type ChangeRequest,
  type ChargeSchedule,
  type Complaint,
  type Flat,
  type FlatArrearsSummary,
  type JournalEntry,
  type MaintenanceBill,
  type Notice,
  type NoticeBoard,
  type NoticeBoardItem,
  type PaymentReceipt,
  type SocietyExpense,
  type SocietyPayment,
  type StaffRole,
} from './types/society';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AccessGate } from './components/AccessGate';
import { DashboardView, type FlatsQuickFilter, type NavTab } from './components/DashboardView';
import { FlatsView } from './components/FlatsView';
import { BillingView } from './components/BillingView';
import { NoticesHelpdeskView } from './components/NoticesHelpdeskView';
import { BuildingSettingsView } from './components/BuildingSettingsView';
import { FlatDetailSheet } from './components/FlatDetailSheet';
import { PaymentModal } from './components/PaymentModal';
import { ReceiptModal } from './components/ReceiptModal';
import {
  WhatsAppShareModal,
  type WhatsAppSharePayload,
} from './components/WhatsAppShareModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { getStaffRoleLabel } from './i18n/translations';

type AccessRole = 'loading' | 'signed_out' | 'unapproved' | 'member' | 'admin';

function SocietyAppInner() {
  const { lang, t } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AccessRole>('loading');
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [isBootstrappedAdmin, setIsBootstrappedAdmin] = useState(false);
  const [memberProfile, setMemberProfile] = useState<BuildingMember | null>(null);
  const [myAccessRequest, setMyAccessRequest] = useState<AccessRequest | null>(null);

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Live Firestore Data (Public vs Private Config Strictly Separated)
  const [publicConfig, setPublicConfig] = useState<BuildingPublicConfig | null>(null);
  const [privateConfig, setPrivateConfig] = useState<BuildingPrivateConfig | null>(null);
  const [legacyConfig, setLegacyConfig] = useState<BuildingConfig | null>(null);
  const [summary, setSummary] = useState<BuildingSummary | null>(null);
  const [noticeBoard, setNoticeBoard] = useState<NoticeBoard | null>(null);
  const [directory, setDirectory] = useState<BuildingDirectory | null>(null);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [bills, setBills] = useState<MaintenanceBill[]>([]);
  const [payments, setPayments] = useState<SocietyPayment[]>([]);
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [expenses, setExpenses] = useState<SocietyExpense[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [chargeSchedules, setChargeSchedules] = useState<ChargeSchedule[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [noticesAdmin, setNoticesAdmin] = useState<Notice[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [members, setMembers] = useState<BuildingMember[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequest[]>([]);
  const [archives, setArchives] = useState<ArchiveRecord[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Navigation & Modal State
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [billingSubTab, setBillingSubTab] = useState<'bills' | 'arrears' | 'expenses'>('bills');
  const [flatsFilter, setFlatsFilter] = useState<FlatsQuickFilter>('all');
  const [selectedFlatId, setSelectedFlatId] = useState<string | null>(null);
  const [paymentBillId, setPaymentBillId] = useState<string | null>(null);
  const [receiptBillId, setReceiptBillId] = useState<string | null>(null);
  const [selectedReceiptRecord, setSelectedReceiptRecord] = useState<PaymentReceipt | null>(null);
  const [whatsAppPayload, setWhatsAppPayload] = useState<WhatsAppSharePayload | null>(null);
  const [initializing, setInitializing] = useState(false);

  const currentMonth = useMemo(() => getCurrentBillingMonth(), []);

  // 1. Auth & Building Membership Gate
  useEffect(() => {
    let memberUnsub: Unsubscribe | null = null;
    let reqUnsub: Unsubscribe | null = null;

    const authUnsub = onAuthStateChanged(auth, async (nextUser) => {
      if (memberUnsub) {
        memberUnsub();
        memberUnsub = null;
      }
      if (reqUnsub) {
        reqUnsub();
        reqUnsub = null;
      }

      setUser(nextUser);
      setMemberProfile(null);
      setMyAccessRequest(null);
      setIsBootstrappedAdmin(false);
      setStaffRole(null);

      if (!nextUser) {
        setRole('signed_out');
        return;
      }

      setRole('loading');

      const bootstrapped =
        Boolean(nextUser.emailVerified) &&
        nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

      if (bootstrapped) {
        setIsBootstrappedAdmin(true);
        setStaffRole('owner');
        setRole('admin');
        return;
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (adminSnap.exists()) {
          const data = adminSnap.data() as Partial<AdminRecord>;
          const resolvedRole: StaffRole =
            data.role === 'secretary' || data.role === 'treasurer' || data.role === 'accountant'
              ? data.role
              : 'secretary';
          setStaffRole(resolvedRole);
          setRole('admin');
          return;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `admins/${nextUser.uid}`);
      }

      // Non-admin user: listen to their own /members/{uid} and /accessRequests/{uid}
      memberUnsub = onSnapshot(
        doc(db, 'members', nextUser.uid),
        (snap) => {
          if (snap.exists()) {
            const m = snap.data() as BuildingMember;
            setMemberProfile(m);
            setRole(m.status === 'approved' ? 'member' : 'unapproved');
          } else {
            setMemberProfile(null);
            setRole('unapproved');
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `members/${nextUser.uid}`)
      );

      reqUnsub = onSnapshot(
        doc(db, 'accessRequests', nextUser.uid),
        (snap) => {
          setMyAccessRequest(snap.exists() ? (snap.data() as AccessRequest) : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `accessRequests/${nextUser.uid}`)
      );
    });

    return () => {
      authUnsub();
      if (memberUnsub) memberUnsub();
      if (reqUnsub) reqUnsub();
    };
  }, []);

  // 2. Role-Scoped Live Firestore Subscriptions
  useEffect(() => {
    if (!user || (role !== 'admin' && role !== 'member')) {
      setPublicConfig(null);
      setPrivateConfig(null);
      setLegacyConfig(null);
      setSummary(null);
      setNoticeBoard(null);
      setDirectory(null);
      setFlats([]);
      setBills([]);
      setPayments([]);
      setReceipts([]);
      setExpenses([]);
      setJournalEntries([]);
      setChargeSchedules([]);
      setAuditLogs([]);
      setNoticesAdmin([]);
      setComplaints([]);
      setMembers([]);
      setAccessRequests([]);
      setAdmins([]);
      setChangeRequests([]);
      setArchives([]);
      return;
    }

    const unsubs: Unsubscribe[] = [];
    const markSynced = () => setLastSyncedAt(new Date().toISOString());

    // Public building singletons (readable by admin and approved residents — zero private bank A/C/IFSC)
    unsubs.push(
      onSnapshot(
        doc(db, 'building', 'publicConfig'),
        (snap) => {
          setPublicConfig(snap.exists() ? (snap.data() as BuildingPublicConfig) : null);
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'building/publicConfig')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'building', 'summary'),
        (snap) => {
          setSummary(snap.exists() ? (snap.data() as BuildingSummary) : null);
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'building/summary')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'building', 'noticeBoard'),
        (snap) => setNoticeBoard(snap.exists() ? (snap.data() as NoticeBoard) : null),
        (err) => handleFirestoreError(err, OperationType.GET, 'building/noticeBoard')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'building', 'directory'),
        (snap) => setDirectory(snap.exists() ? (snap.data() as BuildingDirectory) : null),
        (err) => handleFirestoreError(err, OperationType.GET, 'building/directory')
      )
    );

    if (role === 'admin') {
      // Private & legacy config strictly Committee-Only
      unsubs.push(
        onSnapshot(
          doc(db, 'building', 'privateConfig'),
          (snap) => setPrivateConfig(snap.exists() ? (snap.data() as BuildingPrivateConfig) : null),
          (err) => handleFirestoreError(err, OperationType.GET, 'building/privateConfig')
        )
      );
      unsubs.push(
        onSnapshot(
          doc(db, 'building', 'config'),
          (snap) => setLegacyConfig(snap.exists() ? (snap.data() as BuildingConfig) : null),
          (err) => handleFirestoreError(err, OperationType.GET, 'building/config')
        )
      );

      const makeAdminQuery = (colName: string): Query =>
        isBootstrappedAdmin
          ? collection(db, colName)
          : query(collection(db, colName), where('committeeUids', 'array-contains', user.uid));

      unsubs.push(
        onSnapshot(
          makeAdminQuery('flats'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Flat);
            list.sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));
            setFlats(list);
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'flats')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('maintenanceBills'),
          (snap) => {
            setBills(snap.docs.map((d) => d.data() as MaintenanceBill));
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'maintenanceBills')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('payments'),
          (snap) => {
            setPayments(snap.docs.map((d) => d.data() as SocietyPayment));
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('receipts'),
          (snap) => setReceipts(snap.docs.map((d) => d.data() as PaymentReceipt)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'receipts')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('expenses'),
          (snap) => setExpenses(snap.docs.map((d) => d.data() as SocietyExpense)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('journalEntries'),
          (snap) => setJournalEntries(snap.docs.map((d) => d.data() as JournalEntry)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'journalEntries')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('chargeSchedules'),
          (snap) => setChargeSchedules(snap.docs.map((d) => d.data() as ChargeSchedule)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'chargeSchedules')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('auditLogs'),
          (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLogEntry)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('notices'),
          (snap) =>
            setNoticesAdmin(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Notice, 'id'>) }))
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'notices')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('complaints'),
          (snap) =>
            setComplaints(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Complaint, 'id'>) }))
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'complaints')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('members'),
          (snap) => setMembers(snap.docs.map((d) => d.data() as BuildingMember)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'members')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'accessRequests'),
          (snap) => setAccessRequests(snap.docs.map((d) => d.data() as AccessRequest)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'accessRequests')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('changeRequests'),
          (snap) => setChangeRequests(snap.docs.map((d) => d.data() as ChangeRequest)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'changeRequests')
        )
      );

      unsubs.push(
        onSnapshot(
          makeAdminQuery('archives'),
          (snap) => setArchives(snap.docs.map((d) => d.data() as ArchiveRecord)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'archives')
        )
      );

      if (isBootstrappedAdmin) {
        unsubs.push(
          onSnapshot(
            collection(db, 'admins'),
            (snap) => setAdmins(snap.docs.map((d) => d.data() as AdminRecord)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
          )
        );
      } else {
        setAdmins([]);
      }
    } else {
      // Approved Resident: strictly scoped to their own linked flat(s), bills, payments, receipts, complaints & requests
      // Dual-query merges legacy residentUid and multi-resident residentUids[] seamlessly.
      const flatMap = new Map<string, Flat>();
      const flushFlats = () => setFlats(Array.from(flatMap.values()));

      unsubs.push(
        onSnapshot(
          query(collection(db, 'flats'), where('residentUid', '==', user.uid)),
          (snap) => {
            snap.docs.forEach((d) => flatMap.set(d.id, d.data() as Flat));
            flushFlats();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'flats')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'flats'), where('residentUids', 'array-contains', user.uid)),
          (snap) => {
            snap.docs.forEach((d) => flatMap.set(d.id, d.data() as Flat));
            flushFlats();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'flats')
        )
      );

      const billMap = new Map<string, MaintenanceBill>();
      const flushBills = () => setBills(Array.from(billMap.values()));

      unsubs.push(
        onSnapshot(
          query(collection(db, 'maintenanceBills'), where('residentUid', '==', user.uid)),
          (snap) => {
            snap.docs.forEach((d) => billMap.set(d.id, d.data() as MaintenanceBill));
            flushBills();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'maintenanceBills')
        )
      );
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'maintenanceBills'),
            where('residentUids', 'array-contains', user.uid)
          ),
          (snap) => {
            snap.docs.forEach((d) => billMap.set(d.id, d.data() as MaintenanceBill));
            flushBills();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'maintenanceBills')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), where('residentUids', 'array-contains', user.uid)),
          (snap) => setPayments(snap.docs.map((d) => d.data() as SocietyPayment)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'receipts'), where('residentUids', 'array-contains', user.uid)),
          (snap) => setReceipts(snap.docs.map((d) => d.data() as PaymentReceipt)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'receipts')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'complaints'), where('residentUid', '==', user.uid)),
          (snap) =>
            setComplaints(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Complaint, 'id'>) }))
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'complaints')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'changeRequests'), where('residentUid', '==', user.uid)),
          (snap) => setChangeRequests(snap.docs.map((d) => d.data() as ChangeRequest)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'changeRequests')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, role, isBootstrappedAdmin]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was canceled.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    // Offline & Shared-Device Privacy: clear sensitive session/storage keys while keeping UI language preference
    try {
      sessionStorage.clear();
      const savedLang = localStorage.getItem('sai_mansarovar_lang');
      localStorage.clear();
      if (savedLang) localStorage.setItem('sai_mansarovar_lang', savedLang);
    } catch {
      // Ignore storage access errors
    }
    setActiveTab('dashboard');
    setSelectedFlatId(null);
    setPaymentBillId(null);
    setReceiptBillId(null);
    setSelectedReceiptRecord(null);
    setWhatsAppPayload(null);
    setLastSyncedAt(null);
  };

  // Shared-Device Privacy (Priority 4): auto sign-out after 30 minutes of inactivity
  useEffect(() => {
    if (!user) return;
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const resetIdleTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        void handleSignOut();
      }, IDLE_TIMEOUT_MS);
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    activityEvents.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));
    resetIdleTimer();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      activityEvents.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
    };
  }, [user]);

  const handleInitialize56Flats = async (buildingName: string) => {
    if (!user) return;
    setInitializing(true);
    try {
      await initializeSaiMansarovarSociety(
        user.uid,
        user.displayName || 'Managing Secretary',
        buildingName
      );
    } finally {
      setInitializing(false);
    }
  };

  const handleMigrateOrResetSociety = async () => {
    if (!user) return;
    setInitializing(true);
    try {
      await wipeLegacySocietyData({
        existingFlats: flats,
        existingBills: bills,
        existingExpenses: expenses,
        existingNotices: noticesAdmin,
        existingComplaints: complaints,
        existingChangeRequests: changeRequests,
        existingArchives: archives,
      });
      await initializeSaiMansarovarSociety(
        user.uid,
        user.displayName || 'Managing Secretary'
      );
    } finally {
      setInitializing(false);
    }
  };

  const handleClearDummyDataStartFresh = async () => {
    if (!user || !isAppOwner) return;
    setInitializing(true);
    try {
      await clearDummyDataAndStartFresh({
        ownerUid: user.uid,
        ownerName: user.displayName || 'App Owner',
        committeeUids,
        existingConfig: config,
        existingFlats: flats,
        existingBills: bills,
        existingExpenses: expenses,
        existingNotices: noticesAdmin,
        existingComplaints: complaints,
        existingChangeRequests: changeRequests,
        existingArchives: archives,
        approvedMembers: members,
      });
    } finally {
      setInitializing(false);
    }
  };

  const openWhatsAppBillReminder = (bill: MaintenanceBill) => {
    setWhatsAppPayload({
      flatId: bill.flatId,
      recipientLabel: bill.ownerName,
      title: t('waBillReminderTitle'),
      defaultMessage: buildBillReminderMessage(bill, config, lang),
      buildMessage: (msgLang) => buildBillReminderMessage(bill, config, msgLang),
    });
  };

  const openWhatsAppArrearsReminder = (item: FlatArrearsSummary) => {
    setWhatsAppPayload({
      flatId: item.flatId,
      recipientLabel: item.ownerName,
      title: t('waArrearsTitle'),
      defaultMessage: buildArrearsReminderMessage(item, config, lang),
      buildMessage: (msgLang) => buildArrearsReminderMessage(item, config, msgLang),
    });
  };

  const openWhatsAppReceipt = (bill: MaintenanceBill) => {
    setWhatsAppPayload({
      flatId: bill.flatId,
      recipientLabel: bill.ownerName,
      title: t('waReceiptTitle'),
      defaultMessage: buildReceiptShareMessage(bill, config, lang),
      buildMessage: (msgLang) => buildReceiptShareMessage(bill, config, msgLang),
    });
  };

  const handleNavigate = (
    tab: NavTab,
    subTab?: 'bills' | 'arrears' | 'expenses'
  ) => {
    if (tab === 'billing' && subTab) {
      setBillingSubTab(subTab);
    }
    setActiveTab(tab);
  };

  const isAdmin = role === 'admin';
  const isAppOwner = staffRole === 'owner';
  const canApprove = canApproveFinanceRole(staffRole);
  const canApproveGovernance = canApproveGovernanceRole(staffRole);

  const config = useMemo(
    () => mergeBuildingConfigs(publicConfig, privateConfig, legacyConfig, isAdmin),
    [publicConfig, privateConfig, legacyConfig, isAdmin]
  );

  const committeeUids = useMemo(() => {
    if (config?.committeeUids && config.committeeUids.length > 0) {
      return config.committeeUids;
    }
    return user ? [user.uid] : [];
  }, [config, user]);

  const dashboardNotices: NoticeBoardItem[] = useMemo(() => {
    if (isAdmin) {
      return [...noticesAdmin]
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
        })
        .map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          category: n.category,
          pinned: n.pinned,
          authorName: n.authorName,
          createdAtIso: n.createdAt?.toDate?.()?.toISOString() ?? '',
        }));
    }
    return noticeBoard?.items || [];
  }, [isAdmin, noticesAdmin, noticeBoard]);

  const pendingRequests = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending'),
    [accessRequests]
  );

  const pendingChangeRequestsCount = useMemo(
    () => changeRequests.filter((r) => r.status === 'pending_approval').length,
    [changeRequests]
  );

  const pendingComplaintsCount = useMemo(
    () => complaints.filter((c) => c.status === 'pending_approval').length,
    [complaints]
  );

  const selectedFlat = useMemo(
    () => flats.find((f) => f.flatNumber === selectedFlatId) || null,
    [flats, selectedFlatId]
  );
  const paymentBill = useMemo(
    () => bills.find((b) => b.billId === paymentBillId) || null,
    [bills, paymentBillId]
  );
  const receiptBill = useMemo(
    () => bills.find((b) => b.billId === receiptBillId) || null,
    [bills, receiptBillId]
  );

  if (role === 'loading') {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-11 h-11 rounded-2xl bg-[#0F4C45] text-white flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-600">{t('loadingLedger')}</p>
        </div>
      </div>
    );
  }

  if (role === 'signed_out' || role === 'unapproved') {
    return (
      <>
        <AccessGate
          user={user}
          accessRequest={myAccessRequest}
          isRevoked={memberProfile?.status === 'revoked'}
          signingIn={signingIn}
          authError={authError}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: t('navHome'), icon: Home },
    { id: 'flats', label: isAdmin ? t('navFlats56') : t('navDirectory'), icon: LayoutGrid },
    { id: 'billing', label: isAdmin ? t('navAccounts') : t('navMyBills'), icon: ReceiptIndianRupee },
    { id: 'notices', label: t('navNotices'), icon: Megaphone },
    { id: 'building', label: t('navSociety'), icon: Settings },
  ];

  const buildingShortTitle =
    lang !== 'en'
      ? t('societyShort')
      : config?.buildingName
      ? config.buildingName.replace(/\s*Co-?op(erative)?\s+Housing\s+Society/i, ' CHS')
      : DEFAULT_SOCIETY_SHORT;

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-slate-900">
      {/* Desktop Sidebar Rail (>= lg) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-slate-200">
          <div className="w-9 h-9 rounded-xl bg-[#0F4C45] text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold text-slate-900 truncate">
            {buildingShortTitle}
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#E8F1EF] text-[#0F4C45] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <LanguageSwitcher variant="sidebar" />
          <div className="px-2 pt-1">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {user?.displayName || t('societyMember')}
            </p>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {staffRole
                ? getStaffRoleLabel(staffRole, lang)
                : `${t('flatPrefix')} ${memberProfile?.flatId || ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Layout Column */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        {/* Top App Bar (56px mobile, 64px desktop) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0F4C45] text-white flex items-center justify-center shrink-0 lg:hidden">
              <Building2 className="w-4 h-4" />
            </div>
            <span className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {buildingShortTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="compact" />
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label={t('signOut')}
              className="lg:hidden min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Viewport Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 lg:pb-10">
          {activeTab === 'dashboard' && (
            <DashboardView
              isAdmin={isAdmin}
              canApprove={canApprove}
              config={config}
              summary={summary}
              flats={flats}
              bills={bills}
              expenses={expenses}
              payments={payments}
              journalEntries={journalEntries}
              lastSyncedAt={lastSyncedAt}
              notices={dashboardNotices}
              complaints={complaints}
              pendingRequests={pendingRequests}
              pendingChangeRequestsCount={pendingChangeRequestsCount}
              pendingComplaintsCount={pendingComplaintsCount}
              currentMonth={currentMonth}
              initializing={initializing}
              onInitialize56Flats={handleInitialize56Flats}
              onMigrateToSaiMansarovar={handleMigrateOrResetSociety}
              onNavigate={handleNavigate}
              onOpenFlatsWithFilter={(filter) => {
                setFlatsFilter(filter);
                setActiveTab('flats');
              }}
              onSelectFlat={(flat) => setSelectedFlatId(flat.flatNumber)}
              onOpenPayment={(bill) => setPaymentBillId(bill.billId)}
              onOpenReceipt={(bill) => setReceiptBillId(bill.billId)}
              onWhatsAppArrearsReminder={openWhatsAppArrearsReminder}
            />
          )}

          {activeTab === 'flats' && (
            <FlatsView
              isAdmin={isAdmin}
              flats={flats}
              directoryItems={directory?.items || []}
              myFlat={!isAdmin ? flats[0] || null : null}
              bills={bills}
              currentMonth={currentMonth}
              initialFilter={flatsFilter}
              onSelectFlat={(flat) => setSelectedFlatId(flat.flatNumber)}
            />
          )}

          {activeTab === 'billing' && (
            <BillingView
              key={billingSubTab}
              isAdmin={isAdmin}
              canApprove={canApprove}
              staffRole={staffRole}
              config={config}
              flats={flats}
              bills={bills}
              expenses={expenses}
              payments={payments}
              receipts={receipts}
              journalEntries={journalEntries}
              chargeSchedules={chargeSchedules}
              currentMonth={currentMonth}
              userUid={user?.uid || ''}
              userName={user?.displayName || 'Managing Committee'}
              committeeUids={committeeUids}
              initialSubTab={billingSubTab}
              onOpenPayment={(bill) => setPaymentBillId(bill.billId)}
              onOpenReceipt={(bill) => setReceiptBillId(bill.billId)}
              onOpenReceiptRecord={(rcpt) => setSelectedReceiptRecord(rcpt)}
              onWhatsAppBillReminder={openWhatsAppBillReminder}
              onWhatsAppArrearsReminder={openWhatsAppArrearsReminder}
              onWhatsAppReceipt={openWhatsAppReceipt}
            />
          )}

          {activeTab === 'notices' && (
            <NoticesHelpdeskView
              isAdmin={isAdmin}
              canApprove={canApprove}
              canApproveGovernance={canApproveGovernance}
              userUid={user?.uid || ''}
              userName={user?.displayName || 'Society Member'}
              memberFlatId={memberProfile?.flatId || null}
              noticesAdmin={noticesAdmin}
              noticeBoardItems={noticeBoard?.items || []}
              complaints={complaints}
              committeeUids={committeeUids}
            />
          )}

          {activeTab === 'building' && (
            <BuildingSettingsView
              isAdmin={isAdmin}
              isAppOwner={isAppOwner}
              canApprove={canApprove}
              canApproveGovernance={canApproveGovernance}
              staffRole={staffRole}
              currentUserUid={user?.uid || ''}
              currentUserName={user?.displayName || 'Committee Admin'}
              config={config}
              summary={summary}
              flats={flats}
              bills={bills}
              expenses={expenses}
              payments={payments}
              receipts={receipts}
              journalEntries={journalEntries}
              chargeSchedules={chargeSchedules}
              auditLogs={auditLogs}
              notices={noticesAdmin}
              complaints={complaints}
              currentMonth={currentMonth}
              accessRequests={accessRequests}
              members={members}
              admins={admins}
              changeRequests={changeRequests}
              archives={archives}
              committeeUids={committeeUids}
              initializing={initializing}
              onResetToSaiMansarovar={handleMigrateOrResetSociety}
              onClearDummyDataStartFresh={handleClearDummyDataStartFresh}
            />
          )}
        </main>
      </div>

      {/* Android-Style Fixed Bottom Tab Bar (< lg) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] px-1 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#0F4C45]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span
                  className={`text-[10px] leading-tight truncate max-w-full ${
                    active ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Drawers */}
      {selectedFlat && (
        <FlatDetailSheet
          flat={selectedFlat}
          allFlats={flats}
          allBills={bills}
          allExpenses={expenses}
          allPayments={payments}
          allJournals={journalEntries}
          config={config}
          currentMonth={currentMonth}
          isAdmin={isAdmin}
          userUid={user?.uid || ''}
          userName={user?.displayName || 'Resident'}
          committeeUids={committeeUids}
          flatChangeRequests={changeRequests.filter((cr) => cr.flatId === selectedFlat.flatNumber)}
          onClose={() => setSelectedFlatId(null)}
          onOpenPayment={(bill) => setPaymentBillId(bill.billId)}
          onOpenReceipt={(bill) => setReceiptBillId(bill.billId)}
          onWhatsAppBillReminder={openWhatsAppBillReminder}
        />
      )}

      {paymentBill && (
        <PaymentModal
          bill={paymentBill}
          config={config}
          allFlats={flats}
          allBills={bills}
          allExpenses={expenses}
          allPayments={payments}
          allReceipts={receipts}
          allJournals={journalEntries}
          currentMonth={currentMonth}
          isAdmin={isAdmin}
          canApprove={canApprove}
          staffRole={staffRole}
          userUid={user?.uid || ''}
          userName={user?.displayName || 'Member'}
          committeeUids={committeeUids}
          onClose={() => setPaymentBillId(null)}
        />
      )}

      {(receiptBill || selectedReceiptRecord) && (
        <ReceiptModal
          bill={receiptBill}
          receipt={selectedReceiptRecord}
          config={config}
          onShareWhatsApp={openWhatsAppReceipt}
          onClose={() => {
            setReceiptBillId(null);
            setSelectedReceiptRecord(null);
          }}
        />
      )}

      {whatsAppPayload && (
        <WhatsAppShareModal
          payload={whatsAppPayload}
          isAdmin={isAdmin}
          onClose={() => setWhatsAppPayload(null)}
        />
      )}

      <OfflineIndicator lastSyncedAt={lastSyncedAt} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <SocietyAppInner />
      </LanguageProvider>
    </ErrorBoundary>
  );
}
