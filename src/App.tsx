import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminShell } from './components/AdminShell';
import { AiGatewayView } from './components/AiGatewayView';
import { AuditLogsView } from './components/AuditLogsView';
import { BillingOrdersView } from './components/BillingOrdersView';
import { CommercializationConfigPanel } from './components/CommercializationConfigPanel';
import { ContentHubView } from './components/ContentHubView';
import { DownloadStatsView } from './components/DownloadStatsView';
import { I18nDashboardView } from './components/I18nDashboardView';
import { LoginGate } from './components/LoginGate';
import { MessagesAdminView } from './components/MessagesAdminView';
import { OverviewView, type OverviewNavContext } from './components/OverviewView';
import { RedeemCodesView } from './components/RedeemCodesView';
import { SyncRecordsView } from './components/SyncRecordsView';
import { ToastStack } from './components/ToastStack';
import { UsersView } from './components/UsersView';
import { VisionFeedbackView } from './components/VisionFeedbackView';
import {
  LiveAdminApiClient,
  getStoredSessionToken,
  setStoredSessionToken,
  type AdminApiClient,
} from './services/adminApi';
import type {
  AdminTab,
  AuditLogEntry,
  OverviewResponse,
  ThemeMode,
  ToastItem,
} from './types/admin';

const THEME_STORAGE_KEY = 'xqx_admin_theme_v1';

const VALID_ADMIN_TABS: ReadonlySet<AdminTab> = new Set<AdminTab>([
  'overview',
  'users',
  'orders',
  'commercialization',
  'ai',
  'vision',
  'messages',
  'codes',
  'sync',
  'content',
  'i18n',
  'downloads',
  'audit',
]);

function readTabFromHash(): AdminTab {
  if (typeof window === 'undefined') return 'overview';
  const raw = window.location.hash.replace(/^#/, '').trim() as AdminTab;
  return VALID_ADMIN_TABS.has(raw) ? raw : 'overview';
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [authenticated, setAuthenticated] = useState<boolean>(
    () => Boolean(getStoredSessionToken()),
  );
  const [authError, setAuthError] = useState<string>('');

  const [activeTab, setActiveTab] = useState<AdminTab>(readTabFromHash);
  const [accessMode, setAccessMode] = useState<string>('public');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Overview shared state
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Cross-module contextual jumps
  const [pendingUserStatusFilter, setPendingUserStatusFilter] = useState<string | undefined>(
    undefined,
  );
  const [pendingUserPlanFilter, setPendingUserPlanFilter] = useState<string | undefined>(
    undefined,
  );
  const [externalOpenUserId, setExternalOpenUserId] = useState<string | null>(null);
  const [pendingSyncUserFilter, setPendingSyncUserFilter] = useState<string>('');
  const [pendingAuditAnomalies, setPendingAuditAnomalies] = useState<boolean>(false);
  const [pendingAuditQuery, setPendingAuditQuery] = useState<string>('');
  const [pendingOrderSubTab, setPendingOrderSubTab] = useState<'orders' | 'skus' | undefined>(
    undefined,
  );
  const [pendingOrderStatus, setPendingOrderStatus] = useState<string | undefined>(undefined);
  const [pendingCommercialSubTab, setPendingCommercialSubTab] = useState<
    'plans' | 'coupons' | 'affiliates' | 'reminders' | undefined
  >(undefined);

  // Toast notifications with timer cleanup
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  // Sync HTML .dark class for Tailwind v4 custom-variant dark & semantic variables
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Sync activeTab <-> URL hash so F5 refresh and browser back/forward preserve current module
  useEffect(() => {
    if (!authenticated) return;
    const expected = `#${activeTab}`;
    if (window.location.hash !== expected) {
      window.location.hash = expected;
    }
  }, [authenticated, activeTab]);

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(readTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleUnauthorized = useCallback((msg: string) => {
    setAuthenticated(false);
    setAuthError(msg);
  }, []);

  const api: AdminApiClient = useMemo(
    () => new LiveAdminApiClient('', handleUnauthorized),
    [handleUnauthorized],
  );

  const loadOverviewBundle = useCallback(async () => {
    if (!authenticated) return;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const [ov, logsRes] = await Promise.all([api.getOverview(), api.getAuditLogs(20)]);
      setOverview(ov);
      setAccessMode(ov.accessMode || 'public');
      setRecentLogs(logsRes.logs || []);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : '加载运行总览失败');
    } finally {
      setOverviewLoading(false);
    }
  }, [api, authenticated]);

  useEffect(() => {
    if (authenticated) {
      loadOverviewBundle();
    }
  }, [authenticated, loadOverviewBundle, refreshSignal]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setRefreshSignal((s) => s + 1);
    setTimeout(() => setRefreshing(false), 320);
  }, []);

  const handleDataMutated = useCallback(() => {
    loadOverviewBundle();
  }, [loadOverviewBundle]);

  const handleLiveLogin = async (token: string) => {
    const client = new LiveAdminApiClient('', handleUnauthorized);
    const res = await client.login(token);
    setAccessMode(res.accessMode || 'public');
    setAuthError('');
    setAuthenticated(true);
    pushToast('已验证管理员密钥并进入后台', 'success');
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore network error on logout
    }
    setStoredSessionToken('');
    setAuthenticated(false);
    setOverview(null);
    setRecentLogs([]);
    setOverviewError(null);
    setPendingUserStatusFilter(undefined);
    setPendingUserPlanFilter(undefined);
    setExternalOpenUserId(null);
    setPendingSyncUserFilter('');
    setPendingAuditAnomalies(false);
    setPendingAuditQuery('');
    setPendingOrderSubTab(undefined);
    setPendingOrderStatus(undefined);
    setPendingCommercialSubTab(undefined);
    setActiveTab('overview');
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    pushToast('已安全退出管理会话', 'info');
  };

  const handleNavigateFromOverview = (tab: AdminTab, ctx?: OverviewNavContext) => {
    if (ctx?.userStatus !== undefined) setPendingUserStatusFilter(ctx.userStatus);
    if (ctx?.userPlan !== undefined) setPendingUserPlanFilter(ctx.userPlan);
    if (ctx?.orderSubTab !== undefined) setPendingOrderSubTab(ctx.orderSubTab);
    if (ctx?.orderStatus !== undefined) setPendingOrderStatus(ctx.orderStatus);
    if (ctx?.commercialSubTab !== undefined) setPendingCommercialSubTab(ctx.commercialSubTab);
    if (ctx?.anomaliesOnly) setPendingAuditAnomalies(true);
    if (ctx?.auditQuery !== undefined) setPendingAuditQuery(ctx.auditQuery);
    setActiveTab(tab);
  };

  const handleClearInitialOrderFilters = useCallback(() => {
    setPendingOrderSubTab(undefined);
    setPendingOrderStatus(undefined);
  }, []);

  const handleClearInitialCommercialSubTab = useCallback(() => {
    setPendingCommercialSubTab(undefined);
  }, []);

  const handleClearInitialUserFilters = useCallback(() => {
    setPendingUserStatusFilter(undefined);
    setPendingUserPlanFilter(undefined);
  }, []);

  const handleInspectUserFromAnywhere = (userId: string) => {
    setExternalOpenUserId(userId);
    setActiveTab('users');
  };

  const handleJumpToSync = (userId: string) => {
    setPendingSyncUserFilter(userId);
    setActiveTab('sync');
  };

  if (!authenticated) {
    return (
      <>
        <LoginGate
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          initialError={authError}
          onLiveLogin={handleLiveLogin}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <AdminShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        accessMode={accessMode}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onLogout={handleLogout}
      >
        {activeTab === 'overview' && (
          <OverviewView
            overview={overview}
            recentLogs={recentLogs}
            loading={overviewLoading}
            error={overviewError}
            onRetry={loadOverviewBundle}
            onNavigateTab={handleNavigateFromOverview}
            onInspectUser={handleInspectUserFromAnywhere}
          />
        )}

        {activeTab === 'users' && (
          <UsersView
            api={api}
            refreshSignal={refreshSignal}
            initialStatusFilter={pendingUserStatusFilter}
            initialPlanFilter={pendingUserPlanFilter}
            onClearInitialFilters={handleClearInitialUserFilters}
            externalOpenUserId={externalOpenUserId}
            onClearExternalUser={() => setExternalOpenUserId(null)}
            onJumpToSync={handleJumpToSync}
            onNotify={pushToast}
            onDataMutated={handleDataMutated}
          />
        )}

        {activeTab === 'orders' && (
          <BillingOrdersView
            api={api}
            refreshSignal={refreshSignal}
            initialSubTab={pendingOrderSubTab}
            initialStatusFilter={pendingOrderStatus}
            onClearInitialFilters={handleClearInitialOrderFilters}
            onInspectUser={handleInspectUserFromAnywhere}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'commercialization' && (
          <CommercializationConfigPanel
            apiBase=""
            token={getStoredSessionToken()}
            initialSubTab={pendingCommercialSubTab}
            onClearInitialSubTab={handleClearInitialCommercialSubTab}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'ai' && (
          <AiGatewayView
            apiBase=""
            token={getStoredSessionToken()}
            refreshSignal={refreshSignal}
            onNotify={pushToast}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {activeTab === 'vision' && (
          <VisionFeedbackView
            api={api}
            refreshSignal={refreshSignal}
            onInspectUser={handleInspectUserFromAnywhere}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'messages' && (
          <MessagesAdminView
            api={api}
            refreshSignal={refreshSignal}
            onInspectUser={handleInspectUserFromAnywhere}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'codes' && (
          <RedeemCodesView
            api={api}
            refreshSignal={refreshSignal}
            onInspectUser={handleInspectUserFromAnywhere}
            onNotify={pushToast}
            onDataMutated={handleDataMutated}
          />
        )}

        {activeTab === 'sync' && (
          <SyncRecordsView
            api={api}
            refreshSignal={refreshSignal}
            initialUserFilter={pendingSyncUserFilter}
            onClearInitialUserFilter={() => setPendingSyncUserFilter('')}
            onInspectUser={handleInspectUserFromAnywhere}
            onNotify={pushToast}
            onDataMutated={handleDataMutated}
          />
        )}

        {activeTab === 'content' && (
          <ContentHubView
            api={api}
            refreshSignal={refreshSignal}
            onNotify={pushToast}
            onDataMutated={handleDataMutated}
          />
        )}

        {activeTab === 'i18n' && (
          <I18nDashboardView
            api={api}
            refreshSignal={refreshSignal}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'downloads' && (
          <DownloadStatsView api={api} refreshSignal={refreshSignal} onNotify={pushToast} />
        )}

        {activeTab === 'audit' && (
          <AuditLogsView
            api={api}
            refreshSignal={refreshSignal}
            initialAnomaliesOnly={pendingAuditAnomalies}
            onClearInitialAnomalies={() => setPendingAuditAnomalies(false)}
            initialQuery={pendingAuditQuery}
            onClearInitialQuery={() => setPendingAuditQuery('')}
            onInspectUser={handleInspectUserFromAnywhere}
            onNotify={pushToast}
          />
        )}
      </AdminShell>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
