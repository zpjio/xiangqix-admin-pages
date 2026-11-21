import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/admin';

interface LoginGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  initialError?: string;
  onLiveLogin: (token: string) => Promise<void>;
  onEnterMockSandbox: () => void;
}

export function LoginGate({
  theme,
  onToggleTheme,
  initialError,
  onLiveLogin,
  onEnterMockSandbox,
}: LoginGateProps) {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError || '');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = token.trim();
    if (!cleaned) {
      setError('请输入管理员密钥 (XQS_ADMIN_TOKEN)');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onLiveLogin(cleaned);
    } catch (err) {
      setError(err instanceof Error ? err.message : '认证失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]">
      {/* Minimal top strip for theme toggle */}
      <div className="flex items-center justify-end px-4 sm:px-6 py-4">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? '切换至清朗浅色主题' : '切换至夜案深色主题'}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors whitespace-nowrap"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{theme === 'dark' ? '清朗浅色' : '夜案深色'}</span>
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="w-full max-w-[400px] rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-6 sm:p-7">
          {/* Brand seal header */}
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="font-serif-seal flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--xq-accent-bg)] text-lg font-bold text-[var(--xq-accent-fg)]"
            >
              象
            </div>
            <div>
              <h1 className="font-serif-seal text-lg font-bold tracking-tight text-[var(--xq-text-primary)]">
                象棋X · 云服务管理台
              </h1>
              <p className="text-[12px] text-[var(--xq-text-muted)]">
                运营数据、会员权益与风控控制台
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-3.5 py-2.5 text-[12px] text-[var(--xq-crimson)]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label
                  htmlFor="admin-token-input"
                  className="text-[12px] font-medium text-[var(--xq-text-secondary)]"
                >
                  管理员密钥
                </label>
                <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                  XQS_ADMIN_TOKEN
                </span>
              </div>
              <div className="relative">
                <input
                  id="admin-token-input"
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="输入管理员高熵密钥"
                  autoComplete="current-password"
                  className="font-mono-num w-full min-h-[44px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-3.5 pr-11 py-2.5 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  aria-label={showToken ? '隐藏密钥' : '显示密钥'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-md text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2.5 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 transition-all"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{submitting ? '正在校验密钥...' : '验证并进入后台'}</span>
            </button>
          </form>

          {/* Subtle lightweight sandbox entry link */}
          <div className="mt-5 pt-4 border-t border-[var(--xq-border)] flex items-center justify-center">
            <button
              type="button"
              onClick={onEnterMockSandbox}
              className="text-[12px] text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)] hover:underline underline-offset-4 transition-colors"
            >
              进入本地演示沙盒 →
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
