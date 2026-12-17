import React, { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronRight,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { clearAuthToken } from '../../api/client';
import { toggleThemeWithWipe, type ThemeTransitionOrigin } from '../../utils/themeManager';
import { MagneticWrapper, MonogramAvatar, TOGGLE_SPRING, useMotionReduced, useToast } from '../shared';

export type PortalNavLayout = 'vertical' | 'horizontal';
export type PortalSidebarMode = 'expanded' | 'collapsible' | 'compact';

export interface PortalNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number | null;
  badgeTone?: 'alert' | 'neutral';
}

export interface PortalNavAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}

interface PortalNavigationShellProps {
  navItems: PortalNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  navLayout: PortalNavLayout;
  sidebarMode: PortalSidebarMode;
  isSidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  primaryAction?: PortalNavAction;
  secondaryAction?: PortalNavAction;
  user?: { full_name?: string; role?: string; email?: string };
  onLogout?: (origin?: ThemeTransitionOrigin) => void;
  showQuickJump?: boolean;
  hideGlobalPrimaryAction?: boolean;
  contentClassName?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

export const PortalNavigationShell: React.FC<PortalNavigationShellProps> = ({
  navItems,
  activeId,
  onSelect,
  navLayout,
  sidebarMode,
  isSidebarCollapsed,
  onToggleCollapse,
  primaryAction,
  secondaryAction,
  user,
  onLogout,
  showQuickJump = false,
  hideGlobalPrimaryAction = false,
  contentClassName = 'max-w-[1440px]',
  ariaLabel = 'Workspace Navigation',
  children,
}) => {
  const isCompact =
    navLayout === 'vertical' &&
    (sidebarMode === 'compact' || (sidebarMode === 'collapsible' && isSidebarCollapsed));
  const PrimaryIcon = primaryAction?.icon;
  const SecondaryIcon = secondaryAction?.icon;

  // Separate Settings from primary flow so it anchors neatly in the bottom utility group on vertical rail
  const mainNavItems =
    navLayout === 'vertical' ? navItems.filter((item) => item.id !== 'settings') : navItems;
  const settingsNavItem = navItems.find((item) => item.id === 'settings');

  const triggerQuickJump = () => {
    window.dispatchEvent(new CustomEvent('menocare:open-command-palette'));
  };

  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark'
  );
  const [isScrolled, setIsScrolled] = useState(false);
  const [logoBurstKey, setLogoBurstKey] = useState(0);
  const toast = useToast();
  const navPillId = useId();
  const railPillId = useId();
  const reduced = useMotionReduced();

  const triggerLogoEasterEgg = () => {
    setLogoBurstKey((k) => k + 1);
    const first = (user?.full_name || '').split(' ')[0];
    const isDoc = user?.role === 'doctor';
    toast.info(
      isDoc
        ? `Thank you for the care you bring${first ? `, ${first}` : ''}.`
        : `Take a slow breath — you're doing great${first ? `, ${first}` : ''}.`
    );
  };

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const syncTheme = () => {
      setIsDarkTheme(document.documentElement.getAttribute('data-theme') === 'dark');
    };
    window.addEventListener('menocare:theme-changed', syncTheme);
    return () => window.removeEventListener('menocare:theme-changed', syncTheme);
  }, []);

  const handleSignOut = (e?: React.MouseEvent<HTMLButtonElement>) => {
    clearAuthToken();
    onLogout?.(e);
  };

  return (
    <div className="w-full min-h-screen mc-canvas-bg">
      {/* Compact Mobile Header (<lg only) */}
      <header
        className={`lg:hidden sticky top-0 z-40 h-14 px-4 flex items-center justify-between border-b backdrop-blur-md transition-[border-color,box-shadow] duration-200 ${
          isScrolled ? 'border-[var(--border-hairline)] shadow-warm-xs' : 'border-transparent'
        }`}
        style={{ backgroundColor: 'color-mix(in srgb, var(--page-bg) 88%, transparent)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/menocare-icon.png"
            alt="MenoCare"
            width={30}
            height={30}
            className="w-[30px] h-[30px] rounded-xl object-contain shrink-0"
          />
          <span
            translate="no"
            className="font-serif text-[19px] font-normal tracking-[-0.02em] text-[var(--text-primary)]"
          >
            MenoCare
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user && <MonogramAvatar name={user.full_name} size="sm" active />}
          {onLogout && (
            <button
              type="button"
              onClick={(e) => handleSignOut(e)}
              aria-label="Sign out"
              className="w-10 h-10 min-h-[40px] min-w-[40px] shrink-0 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Horizontal Floating Navigation Bar (lg+, only when user opts into horizontal mode) */}
      {navLayout === 'horizontal' && (
        <div
          className={`hidden lg:block sticky top-0 z-30 backdrop-blur-md border-b transition-[border-color,box-shadow] duration-200 ${
            isScrolled
              ? 'border-[var(--mc-studio-border)] shadow-warm-xs'
              : 'border-transparent'
          }`}
          style={{ backgroundColor: 'color-mix(in srgb, var(--page-bg) 86%, transparent)' }}
        >
          <div className="max-w-[1520px] mx-auto px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-5 min-w-0">
              <div className="flex items-center gap-2.5 shrink-0">
                <img
                  src="/menocare-icon.png"
                  alt="MenoCare"
                  width={32}
                  height={32}
                  className="w-8 h-8 rounded-xl object-contain shrink-0"
                />
                <span
                  translate="no"
                  className="font-serif text-[20px] font-normal tracking-[-0.02em] text-[var(--text-primary)]"
                >
                  MenoCare
                </span>
              </div>

              <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none" aria-label={ariaLabel}>
                {navItems.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeId === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onSelect(tab.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative h-9 flex items-center gap-2 px-3.5 rounded-full text-[13px] transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                        isActive
                          ? 'text-[var(--text-on-accent)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] font-medium'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={navPillId}
                          transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-[var(--primary)] shadow-warm-xs"
                        />
                      )}
                      <motion.span
                        animate={
                          isActive && !reduced
                            ? { scale: [1, 1.18, 1], rotate: [0, -8, 0] }
                            : undefined
                        }
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="relative z-10 inline-flex shrink-0"
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </motion.span>
                      <span className="relative z-10">{tab.label}</span>
                      {tab.badge !== null && tab.badge !== undefined && tab.badge > 0 && (
                        <span
                          className={`relative z-10 text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                            isActive
                              ? 'text-[var(--text-on-accent)]'
                              : tab.badgeTone === 'alert'
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                          }`}
                          style={
                            isActive
                              ? { backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 16%, transparent)' }
                              : undefined
                          }
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => setIsDarkTheme(toggleThemeWithWipe(e) === 'dark')}
                aria-label={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
                className="w-9 h-9 rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center shadow-warm-xs transition-colors cursor-pointer"
              >
                {isDarkTheme ? (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              {showQuickJump && (
                <button
                  type="button"
                  onClick={triggerQuickJump}
                  aria-label="Quick jump search"
                  className="h-9 px-3 rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-2 shadow-warm-xs transition-colors cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <kbd translate="no" className="text-[10.5px] font-semibold text-[var(--text-muted)]">
                    ⌘&nbsp;K
                  </kbd>
                </button>
              )}

              {!hideGlobalPrimaryAction && primaryAction && PrimaryIcon && (
                <MagneticWrapper>
                  <button
                    type="button"
                    onClick={primaryAction.onClick}
                    className="mc-press h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 shadow-warm-xs transition-colors cursor-pointer"
                  >
                    <PrimaryIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{primaryAction.label}</span>
                  </button>
                </MagneticWrapper>
              )}

              {user && (
                <div className="flex items-center gap-1.5 pl-1">
                  <MonogramAvatar name={user.full_name} size="sm" active />
                  {onLogout && (
                    <button
                      type="button"
                      onClick={(e) => handleSignOut(e)}
                      title="Sign out"
                      aria-label="Sign out"
                      className="w-9 h-9 rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] text-[var(--text-secondary)] hover:text-[var(--status-error)] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Frameless Workspace: Full-Height Floating Left Rail + Open Canvas */}
      <div className={navLayout === 'vertical' ? 'w-full lg:flex lg:items-start' : 'w-full'}>
        {navLayout === 'vertical' && (
          <aside
            aria-label={ariaLabel}
            className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen py-6 px-3.5 justify-between transition-[width] duration-200 ${
              isCompact ? 'w-[84px] items-center' : 'w-[236px]'
            }`}
          >
            {/* Top Brand Emblem */}
            <div className={`flex flex-col gap-6 ${isCompact ? 'items-center' : ''}`}>
              <button
                type="button"
                onClick={() => {
                  triggerLogoEasterEgg();
                  onSelect('overview');
                }}
                className={`relative flex items-center gap-2.5 cursor-pointer rounded-2xl focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  isCompact ? 'justify-center p-1' : 'px-2 py-1'
                }`}
                aria-label="MenoCare Home"
              >
                {logoBurstKey > 0 && !reduced && (
                  <motion.span
                    key={logoBurstKey}
                    aria-hidden="true"
                    initial={{ scale: 0.6, opacity: 0.85 }}
                    animate={{ scale: 1.9, opacity: 0 }}
                    transition={{ duration: 0.7, ease: 'easeOut' }}
                    className="absolute left-2 w-8 h-8 rounded-full border-2 border-[var(--primary)] pointer-events-none"
                  />
                )}
                <img
                  src="/menocare-icon.png"
                  alt="MenoCare"
                  width={36}
                  height={36}
                  className="w-9 h-9 rounded-xl object-contain shrink-0"
                />
                {!isCompact && (
                  <span
                    translate="no"
                    className="font-serif text-[21px] font-normal tracking-[-0.02em] text-[var(--text-primary)]"
                  >
                    MenoCare
                  </span>
                )}
              </button>

              {/* Primary Navigation Rail (MindBridge-inspired circular active buttons) */}
              <nav className={`flex flex-col gap-2 ${isCompact ? 'items-center' : 'w-full'}`} aria-label={ariaLabel}>
                {mainNavItems.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeId === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onSelect(tab.id)}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={tab.label}
                      title={isCompact ? tab.label : undefined}
                      className={`group relative flex items-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                        isCompact
                          ? `w-11 h-11 rounded-full justify-center ${
                              isActive
                                ? 'text-[var(--text-on-accent)]'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] hover:shadow-warm-xs'
                            }`
                          : `w-full h-11 px-3.5 gap-3 rounded-full text-[13.5px] ${
                              isActive
                                ? 'text-[var(--text-on-accent)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] font-medium'
                            }`
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={railPillId}
                          transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                          aria-hidden="true"
                          className={`absolute inset-0 rounded-full bg-[var(--primary)] ${
                            isCompact ? 'shadow-warm-md' : 'shadow-warm-sm'
                          }`}
                        />
                      )}
                      <motion.span
                        animate={
                          isActive && !reduced
                            ? { scale: [1, 1.18, 1], rotate: [0, -8, 0] }
                            : undefined
                        }
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="relative z-10 inline-flex shrink-0"
                      >
                        <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                      </motion.span>
                      {!isCompact && <span className="relative z-10 truncate flex-1 text-left">{tab.label}</span>}
                      {!isCompact && tab.badge !== null && tab.badge !== undefined && tab.badge > 0 && (
                        <span
                          className={`relative z-10 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10.5px] font-semibold tabular-nums ${
                            isActive
                              ? 'text-[var(--text-on-accent)]'
                              : tab.badgeTone === 'alert'
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : 'bg-[var(--card-bg)] text-[var(--text-secondary)]'
                          }`}
                          style={
                            isActive
                              ? { backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 16%, transparent)' }
                              : undefined
                          }
                        >
                          {tab.badge}
                        </span>
                      )}
                      {isCompact && tab.badge !== null && tab.badge !== undefined && tab.badge > 0 && (
                        <span
                          aria-hidden="true"
                          className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[var(--page-bg)] ${
                            tab.badgeTone === 'alert' ? 'bg-[var(--status-error)]' : 'bg-[var(--accent-secondary)]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Bottom Anchored Utility Controls (Report, Settings, Expand/Collapse, Sign Out) */}
            <div className={`flex flex-col gap-1.5 ${isCompact ? 'items-center' : 'w-full'}`}>
              {secondaryAction && SecondaryIcon && (
                <button
                  type="button"
                  onClick={secondaryAction.onClick}
                  aria-label={secondaryAction.label}
                  title={isCompact ? secondaryAction.label : undefined}
                  className={`flex items-center transition-colors cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] ${
                    isCompact
                      ? 'w-10 h-10 rounded-full justify-center'
                      : 'w-full h-10 px-3.5 gap-3 rounded-full text-[13px] font-medium'
                  }`}
                >
                  <SecondaryIcon className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
                  {!isCompact && <span className="truncate">{secondaryAction.label}</span>}
                </button>
              )}

              {settingsNavItem && (
                <button
                  type="button"
                  onClick={() => onSelect('settings')}
                  aria-current={activeId === 'settings' ? 'page' : undefined}
                  aria-label="Settings"
                  title={isCompact ? 'Settings' : undefined}
                  className={`flex items-center transition-colors cursor-pointer ${
                    isCompact
                      ? `w-10 h-10 rounded-full justify-center ${
                          activeId === 'settings'
                            ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)]'
                        }`
                      : `w-full h-10 px-3.5 gap-3 rounded-full text-[13px] ${
                          activeId === 'settings'
                            ? 'bg-[var(--primary)] text-[var(--text-on-accent)] font-semibold shadow-warm-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] font-medium'
                        }`
                  }`}
                >
                  <Settings className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
                  {!isCompact && <span>Settings</span>}
                </button>
              )}

              {(sidebarMode === 'collapsible' || sidebarMode === 'compact') && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label={isCompact ? 'Expand navigation rail' : 'Collapse navigation rail'}
                  title={isCompact ? 'Expand navigation' : 'Collapse navigation'}
                  className={`flex items-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer ${
                    isCompact
                      ? 'w-10 h-10 rounded-full justify-center'
                      : 'w-full h-10 px-3.5 gap-3 rounded-full text-[12.5px] font-medium'
                  }`}
                >
                  <ChevronRight
                    className={`w-[17px] h-[17px] transition-transform duration-200 ${isCompact ? '' : 'rotate-180'}`}
                    aria-hidden="true"
                  />
                  {!isCompact && <span>Collapse</span>}
                </button>
              )}

              {onLogout && (
                <button
                  type="button"
                  onClick={(e) => handleSignOut(e)}
                  aria-label="Sign out"
                  title={isCompact ? 'Sign out' : undefined}
                  className={`flex items-center text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--blush-fill)] transition-colors cursor-pointer ${
                    isCompact
                      ? 'w-10 h-10 rounded-full justify-center'
                      : 'w-full h-10 px-3.5 gap-3 rounded-full text-[12.5px] font-medium'
                  }`}
                >
                  <LogOut className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
                  {!isCompact && <span>Sign Out</span>}
                </button>
              )}
            </div>
          </aside>
        )}

        {/* Open Canvas Workspace */}
        <main
          id="main-content"
          className={`flex-1 min-w-0 w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 lg:pt-6 pb-10 space-y-6 ${contentClassName}`}
        >
          {/* Floating Minimal Top Utility Cluster on Desktop (Vertical Mode only — zero heavy navbar!) */}
          {navLayout === 'vertical' && (
            <div className="hidden lg:flex items-center justify-end gap-2.5 -mb-2">
              {showQuickJump && (
                <button
                  type="button"
                  onClick={triggerQuickJump}
                  aria-label="Quick jump search"
                  className="h-10 px-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-2 shadow-warm-xs hover:shadow-warm-sm transition-all cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>Quick search…</span>
                  <kbd
                    translate="no"
                    className="px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-[var(--surface-secondary)] text-[var(--text-muted)]"
                  >
                    ⌘&nbsp;K
                  </kbd>
                </button>
              )}

              {!hideGlobalPrimaryAction && primaryAction && PrimaryIcon && (
                <MagneticWrapper>
                  <button
                    type="button"
                    onClick={primaryAction.onClick}
                    className="mc-press h-10 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 shadow-warm-xs transition-colors cursor-pointer"
                  >
                    <PrimaryIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{primaryAction.label}</span>
                  </button>
                </MagneticWrapper>
              )}

              {user && (
                <button
                  type="button"
                  onClick={() => onSelect('settings')}
                  title={`${user.full_name} · Settings`}
                  className="h-10 pl-1.5 pr-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] shadow-warm-xs hover:shadow-warm-sm inline-flex items-center gap-2 transition-shadow cursor-pointer"
                >
                  <MonogramAvatar name={user.full_name} size="sm" active />
                  <span className="text-[12.5px] font-medium text-[var(--text-primary)] max-w-[150px] truncate">
                    {user.full_name}
                  </span>
                </button>
              )}
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
};
