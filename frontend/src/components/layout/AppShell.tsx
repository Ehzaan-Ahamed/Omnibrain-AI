import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Code2,
  Compass,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  Home,
  LogOut,
  Menu,
  MessageSquareQuote,
  Moon,
  Scale,
  Search,
  Settings,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { OmniLogo } from '@/components/ui/Logo';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, formatDateTime } from '@/lib/utils';
import type { SessionSummary } from '@/types/api';

const PRIMARY_TABS = [
  { to: '/dashboard', label: 'Home', icon: Home, color: 'text-indigo-600 dark:text-indigo-300' },
  { to: '/playground', label: 'Playground', icon: Cpu, color: 'text-violet-600 dark:text-violet-300' },
  { to: '/compare', label: 'Compare', icon: GitCompareArrows, color: 'text-sky-600 dark:text-sky-300' },
  { to: '/consensus', label: 'Consensus', icon: Scale, color: 'text-emerald-600 dark:text-emerald-300' },
  { to: '/debate', label: 'Debate', icon: MessageSquareQuote, color: 'text-amber-600 dark:text-amber-300' },
  { to: '/benchmarks', label: 'Benchmarks', icon: FlaskConical, color: 'text-rose-600 dark:text-rose-300' },
];

const MORE_ITEMS = [
  { to: '/models', label: 'Model Registry', desc: 'Verified catalog & observed stats', icon: Activity, bg: 'bg-sky-500/12 text-sky-600' },
  { to: '/router', label: 'Model Router', desc: 'Smart benchmark recommendations', icon: Compass, bg: 'bg-indigo-500/12 text-indigo-600' },
  { to: '/research', label: 'Research Notebook', desc: 'Sources & claim verification', icon: BookOpen, bg: 'bg-violet-500/12 text-violet-600' },
  { to: '/api-studio', label: 'Developer API Studio', desc: 'API keys, docs & logs', icon: Code2, bg: 'bg-emerald-500/12 text-emerald-600' },
  { to: '/usage', label: 'Usage & Budgets', desc: 'Tokens, limits & CSV exports', icon: Wallet, bg: 'bg-amber-500/12 text-amber-600' },
  { to: '/settings', label: 'Settings & Vault', desc: 'Encrypted API keys & security', icon: Settings, bg: 'bg-rose-500/12 text-rose-600' },
];

const ALL_ITEMS = [
  ...PRIMARY_TABS.map((t) => ({ to: t.to, label: t.label, icon: t.icon })),
  ...MORE_ITEMS.map((m) => ({ to: m.to, label: m.label, icon: m.icon })),
];

export const AppShell: React.FC = () => {
  const { user, logout, theme, toggleTheme } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [providerStats, setProviderStats] = useState<{ ready: number; total: number } | null>(null);
  const [recentSessions, setRecentSessions] = useState<SessionSummary[]>([]);

  useEffect(() => {
    setMobileOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    apiRequest<{ providers: Array<{ configured?: boolean }> }>('/providers')
      .then((res) => {
        setProviderStats({ ready: res.providers.filter((p) => p.configured).length, total: res.providers.length });
      })
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    if (!paletteOpen) return;
    apiRequest<{ items: SessionSummary[] }>('/sessions?limit=8')
      .then((res) => setRecentSessions(res.items))
      .catch(() => setRecentSessions([]));
  }, [paletteOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isMoreActive = MORE_ITEMS.some((m) => location.pathname.startsWith(m.to));
  const q = paletteQuery.toLowerCase().trim();
  const filteredNav = ALL_ITEMS.filter((i) => i.label.toLowerCase().includes(q));
  const filteredSessions = recentSessions.filter(
    (s) => !q || s.title.toLowerCase().includes(q) || s.prompt.toLowerCase().includes(q)
  );

  const initials = (user?.full_name || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen aurora-canvas text-ink flex flex-col">
      {/* Floating Creative Top Navigation (NO Sidebar!) */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3">
        <div className="max-w-[1440px] mx-auto h-14 px-3.5 sm:px-4 rounded-2xl bg-surface/85 backdrop-blur-xl border border-line-strong shadow-[0_8px_30px_-12px_rgba(79,70,229,0.16)] flex items-center justify-between gap-3">
          {/* Brand */}
          <Link to="/dashboard" className="shrink-0">
            <OmniLogo size={30} />
          </Link>

          {/* Animated Center Pill Tabs */}
          <nav className="hidden xl:flex items-center gap-0.5 p-1 rounded-xl bg-panel/80 border border-line">
            {PRIMARY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = location.pathname.startsWith(tab.to);
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={cn(
                    'relative px-3 py-1.5 rounded-lg text-[13px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap',
                    active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="topNavPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-surface shadow-sm border border-line"
                    />
                  )}
                  <Icon className={cn('w-3.5 h-3.5 relative z-10', active ? tab.color : 'text-ink-subtle')} />
                  <span className="relative z-10">{tab.label}</span>
                </NavLink>
              );
            })}

            {/* More Studios Mega-Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className={cn(
                  'relative px-3 py-1.5 rounded-lg text-[13px] font-semibold flex items-center gap-1 transition-colors',
                  isMoreActive ? 'text-indigo-600 dark:text-indigo-300 bg-surface shadow-sm border border-line' : 'text-ink-muted hover:text-ink'
                )}
              >
                <span>Studios</span>
                <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', moreOpen && 'rotate-180')} />
              </button>

              <AnimatePresence>
                {moreOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    className="absolute right-0 top-11 w-[460px] p-3 rounded-2xl bg-surface border border-line-strong shadow-2xl grid grid-cols-2 gap-1.5 z-50"
                  >
                    {MORE_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          className="p-2.5 rounded-xl hover:bg-panel transition-colors flex items-start gap-2.5 group"
                        >
                          <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105', item.bg)}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink">{item.label}</div>
                            <div className="text-[11px] text-ink-subtle leading-snug">{item.desc}</div>
                          </div>
                        </Link>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 h-8 px-3 rounded-xl bg-panel border border-line text-xs text-ink-muted hover:border-indigo-300 hover:text-ink transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface border border-line text-ink-subtle">⌘K</kbd>
            </button>

            {providerStats && (
              <Link
                to="/settings"
                title="Provider API Vault"
                className="hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/15 transition-colors"
              >
                <span className="relative flex h-2 w-2">
                  <span className={cn('animate-ping absolute inline-flex h-full w-full rounded-full opacity-75', providerStats.ready > 0 ? 'bg-emerald-400' : 'bg-amber-400')} />
                  <span className={cn('relative inline-flex rounded-full h-2 w-2', providerStats.ready > 0 ? 'bg-emerald-500' : 'bg-amber-500')} />
                </span>
                <span className="tabular-nums">{providerStats.ready}/{providerStats.total}</span>
              </Link>
            )}

            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="h-8 w-8 rounded-xl border border-line bg-panel text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-600" />}
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-1.5 pr-1 py-1 rounded-xl border border-line bg-surface">
              <div className="w-7 h-7 rounded-lg brand-gradient text-white text-[11px] font-bold flex items-center justify-center">
                {initials}
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="p-1 text-ink-subtle hover:text-conflict rounded-lg hover:bg-panel transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              onClick={() => setMobileOpen(true)}
              className="xl:hidden h-8 w-8 rounded-xl border border-line bg-panel text-ink-muted flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fullscreen Sheet */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 xl:hidden bg-slate-900/40 backdrop-blur-sm flex justify-end"
            onClick={() => setMobileOpen(false)}
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="w-80 max-w-[88vw] bg-surface h-full p-4 flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <OmniLogo size={26} />
                <button onClick={() => setMobileOpen(false)} className="p-1.5 rounded-lg hover:bg-panel">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-4 space-y-1">
                {ALL_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium',
                          isActive ? 'brand-gradient text-white shadow-md' : 'text-ink-muted hover:bg-panel'
                        )
                      }
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
              <button
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl bg-rose-500/10 text-conflict text-sm font-semibold flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" /> Sign out ({user?.full_name.split(' ')[0]})
              </button>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Page Canvas with Smooth Route Transition */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 py-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Command Palette */}
      <AnimatePresence>
        {paletteOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-900/45 backdrop-blur-sm"
            onClick={() => setPaletteOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              className="w-full max-w-xl rounded-2xl bg-surface border border-line-strong shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line">
                <Search className="w-4 h-4 text-indigo-500" />
                <input
                  autoFocus
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder="Jump to any studio or search saved sessions..."
                  className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
                />
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-panel border border-line text-ink-subtle">ESC</kbd>
              </div>
              <div className="max-h-96 overflow-y-auto p-2 space-y-3">
                {filteredNav.length > 0 && (
                  <div>
                    <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">Studios</div>
                    {filteredNav.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.to}
                          onClick={() => {
                            navigate(item.to);
                            setPaletteOpen(false);
                            setPaletteQuery('');
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-[13px] text-ink-muted hover:text-ink hover:bg-indigo-50/70 dark:hover:bg-panel transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4 text-indigo-500" />
                            <span>{item.label}</span>
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-ink-subtle" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredSessions.length > 0 && (
                  <div className="pt-2 border-t border-line">
                    <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">Saved Runs</div>
                    {filteredSessions.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          navigate(`/compare/${s.id}`);
                          setPaletteOpen(false);
                          setPaletteQuery('');
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left hover:bg-indigo-50/70 dark:hover:bg-panel transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-ink truncate">{s.title}</div>
                          <div className="text-[11px] text-ink-subtle">
                            {s.completed_count}/{s.response_count} ok · {formatDateTime(s.created_at)}
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 shrink-0">
                          {s.task_category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
