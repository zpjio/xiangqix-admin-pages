import { useState, type ReactNode } from 'react';
import {
  Activity,
  BellRing,
  BookOpen,
  Cloud,
  Download,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Receipt,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { AdminTab, ThemeMode } from '../types/admin';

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

const NAV_ITEMS: {
  id: AdminTab;
  label: string;
  shortLabel: string;
  icon: typeof Activity;
}[] = [
  { id: 'overview', label: '运行总览', shortLabel: '总览', icon: Activity },
  { id: 'users', label: '注册用户与会员', shortLabel: '用户', icon: Users },
  { id: 'orders', label: '订单与定价', shortLabel: '定价', icon: Receipt },
  { id: 'messages', label: '消息推送', shortLabel: '消息', icon: BellRing },
  { id: 'codes', label: '兑换码批次', shortLabel: '兑换码', icon: KeyRound },
  { id: 'sync', label: '云端同步数据', shortLabel: '云数据', icon: Cloud },
  { id: 'content', label: '内容与谱包发布', shortLabel: '内容', icon: BookOpen },
  { id: 'downloads', label: '下载统计', shortLabel: '下载', icon: Download },
  { id: 'audit', label: '安全审计日志', shortLabel: '审计', icon: ShieldAlert },
];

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
  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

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
          onClick={onLogout}
          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-crimson)] hover:brightness-110 transition-all whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>退出</span>
        </button>
      </div>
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

        <nav aria-label="后台模块导航" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap ${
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

            <nav aria-label="移动与平板导航" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      onSelectTab(item.id);
                      setNavDrawerOpen(false);
                    }}
                    className={`flex w-full min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] transition-colors ${
                      active
                        ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                        : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="px-4 pb-5 pb-safe shrink-0">{renderEnvControls()}</div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header: 52px on mobile, 56px on md+ */}
        <header className="sticky top-0 z-30 flex h-[52px] md:h-14 items-center justify-between gap-3 border-b border-[var(--xq-border)] bg-[var(--xq-bg-surface)]/95 backdrop-blur-sm px-3 sm:px-5 lg:px-6 shrink-0">
          {/* Left Zone: Mobile seal+title / Tablet menu+breadcrumb / Desktop breadcrumb */}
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

          {/* Right Zone: Clean single-line utility actions */}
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

      {/* Mobile Fixed Bottom Tab Bar (< md, 58px height; 52+58 = 110px <= 15% of 844px) */}
      <nav
        aria-label="底部快捷导航"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--xq-border)] bg-[var(--xq-bg-surface)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-6 h-[58px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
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
        </div>
      </nav>
    </div>
  );
}
