import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, X, type LucideIcon } from 'lucide-react';
import { StatusPill } from '../StatusPill';
import { PageTransitionContainer, TOGGLE_SPRING, useMotionReduced } from '../motion/MotionPrimitives';
import {
  prefersReducedMotion,
  revealTargetHorizontally,
  useHorizontalScrollFade,
} from '../SegmentedControl';

export interface SettingsSectionItem {
  id: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  group?: string;
}

interface SettingsShellProps {
  title?: string;
  subtitle?: string;
  roleBadge: string;
  roleIcon?: React.ReactNode;
  sections: SettingsSectionItem[];
  activeSection: string;
  onSelectSection: (id: string) => void;
  children: React.ReactNode;
}

/** Width (px) of the soft fade on each scrollable edge of the mobile/tablet section strip. */
const SECTION_FADE_PX = 24;
/** Breathing room kept around the active pill so it never sits under an edge fade. */
const SECTION_REVEAL_MARGIN_PX = 32;

export function SettingsShell({
  title = 'Settings',
  subtitle,
  roleBadge,
  roleIcon,
  sections,
  activeSection,
  onSelectSection,
  children,
}: SettingsShellProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const sectionNavRef = useRef<HTMLElement | null>(null);
  const activeSectionRef = useRef<HTMLButtonElement | null>(null);
  const previousActiveSectionRef = useRef(activeSection);
  const sectionPillId = useId();
  const reduced = useMotionReduced();

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter(
      (sec) =>
        sec.label.toLowerCase().includes(q) ||
        (sec.description && sec.description.toLowerCase().includes(q)) ||
        (sec.group && sec.group.toLowerCase().includes(q))
    );
  }, [sections, searchQuery]);

  const hasGroups = useMemo(
    () => filteredSections.some((sec) => Boolean(sec.group)),
    [filteredSections]
  );

  const groupedSections = useMemo(() => {
    if (!hasGroups) return [{ groupName: null as string | null, items: filteredSections }];
    const order: string[] = [];
    const map = new Map<string, SettingsSectionItem[]>();
    for (const sec of filteredSections) {
      const key = sec.group?.trim() || 'General';
      if (!map.has(key)) {
        order.push(key);
        map.set(key, []);
      }
      map.get(key)!.push(sec);
    }
    return order.map((groupName) => ({
      groupName,
      items: map.get(groupName) || [],
    }));
  }, [filteredSections, hasGroups]);

  // Scroll the active pill fully into view (<lg horizontal strip only; no-ops on the lg+ rail).
  const revealActiveSection = useCallback((behavior: ScrollBehavior) => {
    const nav = sectionNavRef.current;
    const activeEl = activeSectionRef.current;
    if (nav && activeEl) {
      revealTargetHorizontally(nav, activeEl, behavior, SECTION_REVEAL_MARGIN_PX);
    }
  }, []);

  const handleSectionNavResize = useCallback(
    () => revealActiveSection('auto'),
    [revealActiveSection]
  );

  const { maskStyle, remeasure } = useHorizontalScrollFade(sectionNavRef, {
    fadePx: SECTION_FADE_PX,
    onResize: handleSectionNavResize,
  });
  const filteredSectionsKey = filteredSections.map((sec) => sec.id).join('\u0001');

  // Snap instantly on mount / when the strip's contents change; glide when the user switches section.
  useLayoutEffect(() => {
    const shouldGlide =
      previousActiveSectionRef.current !== activeSection && !prefersReducedMotion();
    previousActiveSectionRef.current = activeSection;
    revealActiveSection(shouldGlide ? 'smooth' : 'auto');
    remeasure();
  }, [activeSection, filteredSectionsKey, revealActiveSection, remeasure]);

  const renderSectionButton = (sec: SettingsSectionItem) => {
    const Icon = sec.icon;
    const active = activeSection === sec.id;
    return (
      <button
        key={sec.id}
        ref={active ? activeSectionRef : undefined}
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => onSelectSection(sec.id)}
        className={`relative shrink-0 lg:w-full inline-flex items-center gap-2 lg:gap-2.5 min-h-[44px] lg:min-h-0 px-4 sm:px-5 lg:px-3.5 py-2 lg:py-2.5 rounded-full lg:rounded-xl text-left whitespace-nowrap lg:whitespace-normal transition-colors duration-150 border outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer ${
          active
            ? 'text-[var(--primary)] border-transparent font-semibold'
            : 'bg-[var(--card-bg)] lg:bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-tint)] border-[var(--border-hairline)] lg:border-transparent shadow-warm-xs lg:shadow-none font-medium'
        }`}
      >
        {active && (
          <motion.span
            layoutId={sectionPillId}
            transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
            aria-hidden="true"
            className="absolute inset-0 rounded-full lg:rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] shadow-warm-xs"
          />
        )}
        <Icon className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="relative z-10 lg:min-w-0 lg:flex-1">
          <span className="block text-[13px] leading-snug whitespace-nowrap lg:truncate">
            {sec.label}
          </span>
          {sec.description && (
            <span
              className={`hidden lg:block text-[11px] font-normal truncate mt-0.5 ${
                active ? 'text-[var(--primary)] opacity-85' : 'text-[var(--text-muted)]'
              }`}
            >
              {sec.description}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-6 pb-10 w-full">
      {/* Open-Canvas Editorial Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-serif text-[28px] sm:text-[34px] font-normal tracking-[-0.025em] text-[var(--text-primary)] leading-[1.12]">
            {title}
          </h1>
          {subtitle && (
            <p className="text-[13.5px] text-[var(--text-secondary)]">{subtitle}</p>
          )}
        </div>
        <StatusPill tone="accent" className="self-start sm:self-auto py-1 px-3">
          {roleIcon}
          <span>{roleBadge}</span>
        </StatusPill>
      </header>

      {/* Responsive Workspace: Sticky Vertical Section Rail (lg+) + Horizontal Pill Bar (<lg) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Section Rail with Quick-Search */}
        <aside className="lg:col-span-3 lg:sticky lg:top-24 space-y-3 min-w-0">
          {/* Sleek Settings Quick-Search */}
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings…"
              aria-label="Filter settings sections"
              className="w-full h-11 lg:h-9 pl-9 pr-11 lg:pr-8 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[13px] lg:text-[12.5px] text-[var(--text-primary)] shadow-warm-xs outline-none focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-[border-color,box-shadow]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear settings search"
                className="absolute right-0 lg:right-2 top-1/2 -translate-y-1/2 w-11 h-11 lg:w-5 lg:h-5 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5 lg:w-3 lg:h-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Section Navigation — crisp rounded-full pills that fade (never hard-slice) at the edges */}
          <nav
            ref={sectionNavRef}
            aria-label="Settings sections"
            role="tablist"
            style={maskStyle}
            className="flex lg:flex-col items-center lg:items-stretch gap-2 lg:gap-1.5 -mx-1 px-1 py-1 lg:mx-0 lg:p-0 overflow-x-auto lg:overflow-visible scrollbar-none overflow-touch"
          >
            {filteredSections.length === 0 ? (
              <div className="w-full px-3.5 py-4 rounded-xl bg-[var(--surface-tint)] border border-dashed border-[var(--border-subtle)] text-center space-y-1.5">
                <p className="text-[12px] text-[var(--text-secondary)]">
                  No sections match &ldquo;{searchQuery.trim()}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="min-h-[40px] lg:min-h-0 inline-flex items-center text-[12px] lg:text-[11.5px] font-semibold text-[var(--primary)] hover:underline outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] rounded px-2 cursor-pointer"
                >
                  Clear filter
                </button>
              </div>
            ) : hasGroups ? (
              groupedSections.map((group, groupIdx) => (
                <div
                  key={group.groupName || groupIdx}
                  className={`flex lg:flex-col items-center lg:items-stretch gap-2 lg:gap-1.5 shrink-0 lg:w-full ${
                    groupIdx > 0
                      ? 'ml-2 lg:ml-0 lg:pt-2.5 lg:mt-1 lg:border-t lg:border-[var(--border-hairline)]'
                      : ''
                  }`}
                >
                  {group.groupName && (
                    <span className="hidden lg:block px-3 pb-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      {group.groupName}
                    </span>
                  )}
                  {group.items.map(renderSectionButton)}
                </div>
              ))
            ) : (
              filteredSections.map(renderSectionButton)
            )}
          </nav>
        </aside>

        {/* Active Section Body */}
        <div className="lg:col-span-9 min-w-0 space-y-5">
          <PageTransitionContainer pageKey={activeSection}>{children}</PageTransitionContainer>
        </div>
      </div>
    </div>
  );
}

interface SettingsCardProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function SettingsCard({
  title,
  description,
  icon,
  headerAction,
  children,
  className = '',
}: SettingsCardProps) {
  return (
    <section
      className={`mc-studio-card p-6 sm:p-7 space-y-5 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
        <div className="flex items-start gap-3 min-w-0">
          {icon && (
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] flex items-center justify-center shrink-0 mt-0.5">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
              {title}
            </h2>
            {description && (
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>
      {children}
    </section>
  );
}
