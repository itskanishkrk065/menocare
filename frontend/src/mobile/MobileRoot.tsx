import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls, useMotionValue, type PanInfo } from 'framer-motion';
import { ChevronLeft, X } from 'lucide-react';
import { useMotionReduced } from '../components/shared/motion/MotionPrimitives';
import { useHaptics } from './controls';
import './mobile.css';

/**
 * Mobile layer: the frame every phone screen lives in.
 *
 * Desktop moves between sections in place. On a phone the same sections are arranged the way
 * people expect on a phone: a few tabs along the bottom, anything else a page that slides in
 * over them and leaves with the back button, a swipe from the left edge or the browser's back.
 */

/** Decisive, without a bounce: the curve of a page settling into place. */
export const PAGE_EASE = [0.32, 0.72, 0, 1] as const;

export interface MobileSheetSpec {
  key: string;
  title?: string;
  content: React.ReactNode;
  /** A sheet that is almost the full screen, for forms and lists to pick from. */
  tall?: boolean;
}

export interface MobileToastAction {
  label: string;
  onClick: () => void;
}

interface MobileToast {
  id: number;
  message: string;
  action?: MobileToastAction;
}

interface MobileChromeValue {
  /** Opens a bottom sheet. The browser's back button closes it. */
  pushSheet: (sheet: MobileSheetSpec) => void;
  /** Closes the open sheet; `then` runs once it is on its way out (for actions inside the sheet). */
  closeSheet: (then?: () => void) => void;
  /** A short message above the tab bar, with an optional action such as Undo. */
  showToast: (message: string, action?: MobileToastAction, durationMs?: number) => void;
}

const MobileChromeContext = createContext<MobileChromeValue | null>(null);

export function useMobileChrome(): MobileChromeValue {
  const value = useContext(MobileChromeContext);
  if (!value) throw new Error('useMobileChrome() is only available inside the mobile layer');
  return value;
}

export function useMobileChromeOptional(): MobileChromeValue | null {
  return useContext(MobileChromeContext);
}

export interface MobileRootProps {
  /** Changes whenever the visible view changes: a tab, or a page shown over a tab. */
  viewKey: string;
  /** True when the view is a page over a tab: it gets a back button and the tab bar steps aside. */
  pushed: boolean;
  /** Title of the pushed page. */
  title?: string;
  /** Leaves the pushed page. */
  onBack?: () => void;
  /** Actions on the right of a pushed page's header. */
  headerActions?: React.ReactNode;
  /** The floating tab bar. It is told to hide while a page is pushed. */
  tabBar: React.ReactNode;
  /** The pushed page scrolls itself instead of using the frame's scroll area. */
  selfScrolling?: boolean;
  /** Extra classes for the pushed page's scroll area (a container class its content expects). */
  pageClassName?: string;
  children: React.ReactNode;
}

type ViewRole = 'tab' | 'page';

interface ViewCustom {
  nextPushed: boolean;
  reduced: boolean;
  width: number;
}

function exitOf(role: ViewRole, c: ViewCustom) {
  if (c.reduced) return { opacity: 0, transition: { duration: 0.16 } };
  if (role === 'page') {
    return c.nextPushed
      ? { opacity: 0, transition: { duration: 0.2, delay: 0.22 } } // another page arrives on top
      : { x: c.width, transition: { duration: 0.42, ease: PAGE_EASE } }; // back to the tab
  }
  return c.nextPushed
    ? { opacity: 0, transition: { duration: 0.01, delay: 0.4 } } // stays put until it is covered
    : { opacity: 0, transition: { duration: 0.12 } }; // another tab takes its place
}

export const MobileRoot: React.FC<MobileRootProps> = ({
  viewKey,
  pushed,
  title,
  onBack,
  headerActions,
  tabBar,
  selfScrolling,
  pageClassName = '',
  children,
}) => {
  const reduced = useMotionReduced();
  const vibrate = useHaptics();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  const [scrolled, setScrolled] = useState(false);

  const [sheet, setSheet] = useState<MobileSheetSpec | null>(null);
  const sheetRef = useRef<MobileSheetSpec | null>(null);
  const afterSheetClose = useRef<(() => void) | null>(null);
  const sheetPanelRef = useRef<HTMLDivElement | null>(null);
  const focusBeforeSheet = useRef<HTMLElement | null>(null);
  const sheetDrag = useDragControls();

  const [toast, setToast] = useState<MobileToast | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const toastSeq = useRef(0);

  const pushedRef = useRef(pushed);
  const rootHashRef = useRef<string | null>(null);
  const wasPushed = useRef(pushed);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const pageX = useMotionValue(0);
  const pageDrag = useDragControls();

  // While a tab is showing, its address is remembered. It is read here, before the portal has
  // written the address of a page that is about to open, so a closing page can put it back.
  useEffect(() => {
    if (!pushed) rootHashRef.current = window.location.hash;
  }, [pushed, viewKey]);

  const cameBackFromPage = wasPushed.current && !pushed;
  useEffect(() => {
    wasPushed.current = pushed;
  }, [pushed]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => setWidth(stage.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // ---- The browser's back button closes what was opened last -------------------------------
  const pushSheet = useCallback((next: MobileSheetSpec) => {
    if (typeof window !== 'undefined' && window.history?.pushState && !sheetRef.current) {
      window.history.pushState({ mcMobile: 'sheet' }, '');
    }
    sheetRef.current = next;
    setSheet(next);
  }, []);

  const closeSheet = useCallback((then?: () => void) => {
    if (!sheetRef.current) {
      then?.();
      return;
    }
    afterSheetClose.current = then ?? null;
    if (typeof window !== 'undefined' && window.history.state?.mcMobile === 'sheet') {
      window.history.back(); // the popstate listener below finishes the close
    } else {
      sheetRef.current = null;
      setSheet(null);
      const pending = afterSheetClose.current;
      afterSheetClose.current = null;
      pending?.();
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    if (window.history.state?.mcMobile === undefined) {
      window.history.replaceState({ ...(window.history.state || {}), mcMobile: 'root' }, '');
    }
    const onPop = () => {
      const marker = window.history.state?.mcMobile;
      if (sheetRef.current && marker !== 'sheet') {
        sheetRef.current = null;
        setSheet(null);
        const pending = afterSheetClose.current;
        afterSheetClose.current = null;
        pending?.();
        return;
      }
      if (marker === 'root' && rootHashRef.current !== null) {
        // Back on the tab: the address bar describes the tab again, not the page that was just left.
        if (window.location.hash !== rootHashRef.current) {
          window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + rootHashRef.current);
        }
        rootHashRef.current = null;
      }
      if (pushedRef.current && marker === 'root') onBackRef.current?.();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ---- A page over a tab is one step in history ----------------------------------------------
  useEffect(() => {
    const was = pushedRef.current;
    if (was === pushed) return;
    pushedRef.current = pushed;
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    if (!pushed) {
      if (window.history.state?.mcMobile === 'page') window.history.back();
      return;
    }
    if (sheetRef.current) {
      // The sheet's own step in history is removed first, so history stays one step per page.
      sheetRef.current = null;
      setSheet(null);
      if (window.history.state?.mcMobile === 'sheet') window.history.back();
    }
    window.history.pushState({ mcMobile: 'page' }, '');
    vibrate('light');
  }, [pushed, vibrate]);

  useEffect(() => () => {
    if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
  }, []);

  const showToast = useCallback((message: string, action?: MobileToastAction, durationMs = 4500) => {
    if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
    toastSeq.current += 1;
    const id = toastSeq.current;
    setToast({ id, message, action });
    toastTimer.current = window.setTimeout(() => {
      setToast((current) => (current && current.id === id ? null : current));
    }, durationMs);
  }, []);

  const chrome = useMemo<MobileChromeValue>(() => ({ pushSheet, closeSheet, showToast }), [pushSheet, closeSheet, showToast]);

  // ---- Focus and keyboard for the sheet -------------------------------------------------------
  useEffect(() => {
    if (!sheet) return;
    focusBeforeSheet.current = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => sheetPanelRef.current?.focus({ preventScroll: true }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSheet();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      focusBeforeSheet.current?.focus?.({ preventScroll: true });
    };
  }, [sheet, closeSheet]);

  const onSheetDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 700) {
      vibrate('light');
      closeSheet();
    }
  };

  const onPageDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x > width * 0.33 || info.velocity.x > 650) {
      vibrate('medium');
      onBackRef.current?.();
    }
  };

  const custom: ViewCustom = { nextPushed: pushed, reduced, width };

  return (
    <MobileChromeContext.Provider value={chrome}>
      <div className="mc-mob-root">
        <div className="mc-mob-stage" ref={stageRef}>
          <AnimatePresence initial={false} custom={custom}>
            {!pushed && (
              <motion.div
                key={`tab:${viewKey}`}
                className="mc-mob-view"
                custom={custom}
                initial={
                  reduced
                    ? { opacity: 0 }
                    : cameBackFromPage
                    ? { x: -0.26 * width, scale: 0.965, opacity: 1 }
                    : { opacity: 0, y: 10, scale: 0.992 }
                }
                animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                exit={exitOf('tab', custom)}
                transition={cameBackFromPage ? { duration: 0.42, ease: PAGE_EASE } : { duration: 0.26, ease: PAGE_EASE }}
              >
                {children}
              </motion.div>
            )}
            {pushed && (
              <motion.div
                key={`page:${viewKey}`}
                className="mc-mob-view mc-mob-view--pushed"
                role="region"
                aria-label={title}
                custom={custom}
                initial={reduced ? { opacity: 0 } : { x: width }}
                animate={{ x: 0, opacity: 1 }}
                exit={exitOf('page', custom)}
                transition={{ duration: 0.42, ease: PAGE_EASE }}
                style={{ x: pageX, touchAction: 'pan-y' }}
                drag={reduced ? false : 'x'}
                dragListener={false}
                dragControls={pageDrag}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={{ left: 0, right: 0.85 }}
                dragMomentum={false}
                dragSnapToOrigin
                onDragEnd={onPageDragEnd}
                onPointerDown={(event) => {
                  // Only a drag that starts at the left edge goes back, so sideways scrolls still work.
                  const bounds = stageRef.current?.getBoundingClientRect();
                  if (!reduced && bounds && event.clientX - bounds.left <= 44) pageDrag.start(event);
                }}
              >
                <div className="mc-mob-navbar" data-elevated={scrolled}>
                  <button
                    type="button"
                    className="mc-mob-navbar__back"
                    aria-label={title ? `Back from ${title}` : 'Back'}
                    onClick={() => {
                      vibrate('light');
                      onBackRef.current?.();
                    }}
                  >
                    <ChevronLeft className="w-[26px] h-[26px]" aria-hidden="true" />
                  </button>
                  <h1 className="mc-mob-navbar__title">{title}</h1>
                  <div className="flex items-center justify-end">{headerActions}</div>
                </div>
                {selfScrolling ? (
                  children
                ) : (
                  <div
                    className={`mc-mob-scroll ${pageClassName}`}
                    onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 6)}
                  >
                    {children}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {sheet && (
              <React.Fragment key={`sheet:${sheet.key}`}>
                <motion.div
                  className="mc-mob-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24 }}
                  onClick={() => closeSheet()}
                />
                <motion.div
                  ref={sheetPanelRef}
                  tabIndex={-1}
                  role="dialog"
                  aria-modal="true"
                  aria-label={sheet.title || 'Sheet'}
                  className="mc-mob-sheet"
                  data-tall={sheet.tall ? 'true' : undefined}
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', stiffness: 440, damping: 44, mass: 0.9 }}
                  drag="y"
                  dragListener={false}
                  dragControls={sheetDrag}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.6 }}
                  dragMomentum={false}
                  dragSnapToOrigin
                  onDragEnd={onSheetDragEnd}
                >
                  <div
                    className="mc-mob-sheet__grip"
                    onPointerDown={(event) => sheetDrag.start(event)}
                    aria-hidden="true"
                  >
                    <span />
                  </div>
                  {sheet.title && (
                    <div className="mc-mob-sheet__head">
                      <h2>{sheet.title}</h2>
                      <button
                        type="button"
                        className="mc-mob-iconbtn"
                        aria-label="Close"
                        onClick={() => {
                          vibrate('light');
                          closeSheet();
                        }}
                      >
                        <X className="w-[20px] h-[20px]" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <div className="mc-mob-sheet__body">{sheet.content}</div>
                </motion.div>
              </React.Fragment>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.id}
                className="mc-mob-toast"
                role="status"
                initial={{ y: 24, opacity: 0, scale: 0.96 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 12, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 480, damping: 36 }}
              >
                <span className="mc-mob-toast__message">{toast.message}</span>
                {toast.action && (
                  <button
                    type="button"
                    className="mc-mob-toast__action"
                    onClick={() => {
                      vibrate('light');
                      const run = toast.action?.onClick;
                      setToast(null);
                      run?.();
                    }}
                  >
                    {toast.action.label}
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {tabBar}
      </div>
    </MobileChromeContext.Provider>
  );
};
