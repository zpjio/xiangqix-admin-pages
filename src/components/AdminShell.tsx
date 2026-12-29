import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  BellRing,
  BookOpen,
  Cloud,
  Cpu,
  Download,
  Eye,
  KeyRound,
  Languages,
  LogOut,
  Menu,
  Moon,
  MoreHorizontal,
  Receipt,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { AdminTab, ThemeMode } from '../types/admin';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminShellProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  accessMode: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  id: AdminTab;
  label: string;
  shortLabel: string;
  icon: typeof Activity;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: '运营概览',
    items: [{ id: 'overview', label: '运行总览', shortLabel: '总览', icon: Activity }],
  },
  {
    title: '用户与营收',
    items: [
      { id: 'users', label: '注册用户与会员', shortLabel: '用户', icon: Users },
      { id: 'orders', label: '订单与定价', shortLabel: '订单', icon: Receipt },
      { id: 'commercialization', label: '档位与推广配置', shortLabel: '配置', icon: SlidersHorizontal },
      { id: 'codes', label: '兑换码批次', shortLabel: '兑换码', icon: KeyRound },
    ],
  },
  {
    title: '内容与分发',
    items: [
      { id: 'downloads', label: '下载统计', shortLabel: '下载', icon: Download },
      { id: 'content', label: '内容与谱包发布', shortLabel: '内容', icon: BookOpen },
      { id: 'i18n', label: '多语言翻译', shortLabel: '多语言', icon: Languages },
      { id: 'messages', label: '消息推送', shortLabel: '消息', icon: BellRing },
    ],
  },
  {
    title: '数据与安全',
    items: [
      { id: 'ai', label: 'AI 网关与用量', shortLabel: 'AI 网关', icon: Cpu },
      { id: 'vision', label: '识别反馈样本', shortLabel: '识图反馈', icon: Eye },
      { id: 'sync', label: '云端同步数据', shortLabel: '云数据', icon: Cloud },
      { id: 'audit', label: '安全审计日志', shortLabel: '审计', icon: ShieldAlert },
    ],
  },
];

const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** 移动端底部导航固定 4 个高频核心入口，其余收拢至「更多」弹层 */
const MOBILE_PRIMARY_IDS: AdminTab[] = ['overview', 'users', 'orders', 'downloads'];
const MOBILE_PRIMARY_ITEMS: NavItem[] = MOBILE_PRIMARY_IDS.map(
  (id) => ALL_NAV_ITEMS.find((n) => n.id === id)!,
);
const MOBILE_MORE_ITEMS: NavItem[] = ALL_NAV_ITEMS.filter(
  (n) => !MOBILE_PRIMARY_IDS.includes(n.id),
);

export function AdminShell({
  activeTab,
  onSelectTab,
  accessMode,
  theme,
  onToggleTheme,
  refreshing,
  onRefresh,
  onLogout,
  children,
}: AdminShellProps) {
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    if (!navDrawerOpen && !mobileMoreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNavDrawerOpen(false);
        setMobileMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navDrawerOpen, mobileMoreOpen]);

  const currentNav = ALL_NAV_ITEMS.find((n) => n.id === activeTab) || ALL_NAV_ITEMS[0];
  const isMoreTabActive = MOBILE_MORE_ITEMS.some((n) => n.id === activeTab);

  const renderEnvControls = () => (
    <div className="space-y-3 border-t border-[var(--xq-border)] pt-4 text-[12px]">
      <div className="flex items-center justify-between text-[var(--xq-text-muted)]">
        <span>访问策略</span>
        <span className="font-mono-num text-[var(--xq-text-secondary)]">
          {accessMode === 'loopback' ? 'loopback · 本地' : 'public · 公网'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 pt-1">
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors whitespace-nowrap"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{theme === 'dark' ? '浅色' : '深色'}</span>
        </button>
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-crimson)] hover:brightness-110 transition-all whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>退出</span>
        </button>
      </div>
    </div>
  );

  const renderGroupedNav = (onPicked?: () => void, touchFriendly = false) => (
    <div className="space-y-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <div className="px-3 pb-1.5 text-[11px] font-medium tracking-wider text-[var(--xq-text-muted)]">
            {group.title}
          </div>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    onSelectTab(item.id);
                    onPicked?.();
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 transition-colors whitespace-nowrap ${
                    touchFriendly ? 'min-h-[44px] py-2.5 text-[14px]' : 'py-2 text-[13px]'
                  } ${
                    active
                      ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                      : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]">
      {/* Desktop Permanent Left Sidebar (>= lg) */}
      <aside
        aria-label="主导航侧边栏"
        className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col border-r border-[var(--xq-border)] bg-[var(--xq-bg-surface)] sticky top-0 h-dvh"
      >
        <div className="flex h-14 items-center gap-2.5 px-5 border-b border-[var(--xq-border)] shrink-0">
          <span
            aria-hidden="true"
            className="font-serif-seal flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--xq-accent-bg)] text-[14px] font-bold text-[var(--xq-accent-fg)]"
          >
            象
          </span>
          <span className="font-serif-seal text-[15px] font-bold tracking-tight whitespace-nowrap">
            象棋X 管理台
          </span>
        </div>

        <nav aria-label="后台模块导航" className="flex-1 overflow-y-auto px-3 py-4">
          {renderGroupedNav()}
        </nav>

        <div className="px-4 pb-4 shrink-0">{renderEnvControls()}</div>
      </aside>

      {/* Tablet / Mobile Slide-out Navigation & Environment Drawer (< lg) */}
      {navDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            aria-hidden="true"
            onClick={() => setNavDrawerOpen(false)}
            className="fixed inset-0 bg-black/55"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="导航与运行环境"
            className="relative z-10 flex w-[280px] max-w-[84vw] flex-col bg-[var(--xq-bg-surface)] border-r border-[var(--xq-border-strong)] h-full shadow-2xl"
          >
            <div className="flex h-14 items-center justify-between px-4 border-b border-[var(--xq-border)] shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="font-serif-seal flex h-7 w-7 items-center justify-center rounded-md bg-[var(--xq-accent-bg)] text-[14px] font-bold text-[var(--xq-accent-fg)]">
                  象
                </span>
                <span className="font-serif-seal text-[15px] font-bold">象棋X 管理台</span>
              </div>
              <button
                type="button"
                onClick={() => setNavDrawerOpen(false)}
                aria-label="关闭导航抽屉"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav aria-label="移动与平板导航" className="flex-1 overflow-y-auto px-3 py-4">
              {renderGroupedNav(() => setNavDrawerOpen(false), true)}
            </nav>

            <div className="px-4 pb-5 pb-safe shrink-0">{renderEnvControls()}</div>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Sheet for Secondary Modules (< md) */}
      {mobileMoreOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex items-end">
          <div
            aria-hidden="true"
            onClick={() => setMobileMoreOpen(false)}
            className="fixed inset-0 bg-black/55"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="更多管理模块"
            className="relative z-10 w-full rounded-t-2xl border-t border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-4 pt-4 pb-6 pb-safe shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[14px] font-semibold">更多模块</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="关闭更多模块"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MOBILE_MORE_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] transition-colors ${
                      active
                        ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header: 52px on mobile, 56px on md+ */}
        <header className="sticky top-0 z-30 flex h-[52px] md:h-14 items-center justify-between gap-3 border-b border-[var(--xq-border)] bg-[var(--xq-bg-surface)]/95 backdrop-blur-sm px-3 sm:px-5 lg:px-6 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setNavDrawerOpen(true)}
              aria-label="打开导航与环境设置"
              className="hidden md:flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]"
            >
              <Menu className="h-4 w-4" />
            </button>

            <span
              aria-hidden="true"
              className="md:hidden font-serif-seal flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--xq-accent-bg)] text-[13px] font-bold text-[var(--xq-accent-fg)]"
            >
              象
            </span>

            <div className="flex items-center gap-2 min-w-0 text-[14px]">
              <span className="hidden md:inline text-[var(--xq-text-muted)] whitespace-nowrap">
                云服务管理
              </span>
              <span className="hidden md:inline text-[var(--xq-text-muted)]">/</span>
              <h1 className="font-semibold text-[var(--xq-text-primary)] truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="刷新当前数据"
              className="inline-flex min-h-[40px] md:min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">刷新</span>
            </button>

            <button
              type="button"
              onClick={() => setNavDrawerOpen(true)}
              aria-label="环境与账号设置"
              className="flex md:hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)] text-[var(--xq-text-primary)]"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Workspace */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 pt-4 sm:pt-5 pb-20 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (< md, 5 columns: 4 primary + More) */}
      <nav
        aria-label="底部快捷导航"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--xq-border)] bg-[var(--xq-bg-surface)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-[58px]">
          {MOBILE_PRIMARY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setMobileMoreOpen(false);
                  onSelectTab(item.id);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  active
                    ? 'text-[var(--xq-accent)] font-semibold'
                    : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                <span className="text-[10px] leading-none whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen((v) => !v)}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
              isMoreTabActive || mobileMoreOpen
                ? 'text-[var(--xq-accent)] font-semibold'
                : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <MoreHorizontal className="h-[19px] w-[19px]" aria-hidden="true" />
            <span className="text-[10px] leading-none whitespace-nowrap">更多</span>
            {isMoreTabActive && (
              <span
                aria-hidden="true"
                className="absolute top-2 right-[28%] h-1.5 w-1.5 rounded-full bg-[var(--xq-accent)]"
              />
            )}
          </button>
        </div>
      </nav>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="确认退出管理会话？"
        description="退出后将立即清除本地会话令牌，重新进入需要再次验证管理员密钥。"
        danger
        confirmLabel="确认退出"
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          setNavDrawerOpen(false);
          setMobileMoreOpen(false);
          onLogout();
        }}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
