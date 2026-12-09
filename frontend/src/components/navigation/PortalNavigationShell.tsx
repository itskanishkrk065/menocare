import React from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

export type PortalNavLayout = 'vertical' | 'horizontal';
export type PortalSidebarMode = 'expanded' | 'collapsible' | 'compact';

export interface PortalNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number | null;
  badgeTone?: 'alert' | 'neutral';
}

interface PortalNavigationShellProps {
  navItems: PortalNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  navLayout: PortalNavLayout;
  sidebarMode: PortalSidebarMode;
  isSidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  primaryAction?: {
    label: string;
    icon: LucideIcon;
    onClick: () => void;
  };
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
  ariaLabel = 'Workspace Navigation',
  children,
}) => {
  const isCompact = navLayout === 'vertical' && (sidebarMode === 'compact' || (sidebarMode === 'collapsible' && isSidebarCollapsed));
  const PrimaryIcon = primaryAction?.icon;

  return (
    <div className="w-full">
      {/* Horizontal Navigation Mode (lg+) */}
      {navLayout === 'horizontal' && (
        <div className="hidden lg:block bg-[var(--card-bg)] border-b border-[var(--card-border)] sticky top-16 z-30">
          <div className="max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
            <nav className="flex items-center gap-1.5 overflow-x-auto scrollbar-none" aria-label={ariaLabel}>
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeId === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelect(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors shrink-0 ${
                      isActive
                        ? 'bg-[var(--sage-fill)] text-[var(--sage-text)] border border-[var(--primary)]/40'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                    {tab.badge !== null && tab.badge !== undefined && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                          tab.badgeTone === 'alert'
                            ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                            : 'bg-[var(--sand-fill)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {primaryAction && PrimaryIcon && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white transition-colors"
              >
                <PrimaryIcon className="w-4 h-4" aria-hidden="true" />
                <span>{primaryAction.label}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body Container: Edge-Flush Vertical Sidebar + Main Content */}
      <div className={navLayout === 'vertical' ? 'w-full lg:flex lg:items-start' : 'w-full'}>
        {navLayout === 'vertical' && (
          <aside
            aria-label={ariaLabel}
            className={`hidden lg:flex flex-col shrink-0 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto border-r border-[var(--card-border)] bg-[var(--card-bg)]/95 p-3.5 pt-4 space-y-2.5 transition-[width] duration-150 ${
              isCompact ? 'w-[76px]' : 'w-60'
            }`}
          >
            {sidebarMode === 'collapsible' && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={isCompact ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
                className="min-h-[38px] px-2.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 transition-colors"
              >
                <ChevronRight
                  className={`w-4 h-4 transition-transform ${isCompact ? '' : 'rotate-180'}`}
                  aria-hidden="true"
                />
                {!isCompact && <span>Collapse</span>}
              </button>
            )}

            {primaryAction && PrimaryIcon && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                title={isCompact ? primaryAction.label : undefined}
                aria-label={primaryAction.label}
                className={`w-full min-h-[42px] rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                  isCompact ? 'px-2' : 'px-3.5'
                }`}
              >
                <PrimaryIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!isCompact && <span>{primaryAction.label}</span>}
              </button>
            )}

            <nav className="flex flex-col gap-1" aria-label={ariaLabel}>
              {navItems.map((tab) => {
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
                    className={`min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border-l-4 ${
                      isCompact ? 'justify-center px-2' : ''
                    } ${
                      isActive
                        ? 'bg-[var(--sage-fill)] text-[var(--sage-text)] border-l-[var(--primary)] border border-[var(--primary)]/35'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--page-bg)] border-l-transparent border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {!isCompact && <span className="truncate flex-1 text-left">{tab.label}</span>}
                    {!isCompact && tab.badge !== null && tab.badge !== undefined && (
                      <span
                        className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold tabular-nums ${
                          tab.badgeTone === 'alert'
                            ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                            : 'bg-[var(--sand-fill)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        <main className="flex-1 min-w-0 max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
};
