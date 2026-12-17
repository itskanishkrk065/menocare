import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { AnimatedOverlay } from '../shared';

interface MobileSheetWrapperProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  hideHeaderOnDesktop?: boolean;
}

export const MobileSheetWrapper: React.FC<MobileSheetWrapperProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-2xl',
  hideHeaderOnDesktop = false,
}) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  return (
    <AnimatedOverlay
      open={isOpen}
      onClose={onClose}
      variant="modal"
      zIndexClassName="z-[60]"
      backdropClassName="flex items-end md:items-center justify-center p-0 md:p-4 backdrop-blur-sm"
      ariaLabel={title}
      panelClassName={`relative w-full ${maxWidth} bg-cream border-t md:border border-[var(--card-border)] rounded-t-[28px] md:rounded-3xl shadow-warm-lg max-h-[92vh] md:max-h-[88vh] flex flex-col overflow-hidden`}
    >
        {/* Mobile Swipe / Grab Handle */}
        <div className="md:hidden w-full pt-3 pb-1 flex justify-center">
          <div className="w-12 h-1.5 rounded-full bg-[var(--card-border)]" />
        </div>

        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b border-[var(--card-border)] flex items-center justify-between shrink-0 ${
            hideHeaderOnDesktop ? 'md:hidden' : ''
          }`}
        >
          <div>
            <h3 className="font-serif text-lg font-semibold text-charcoal">{title}</h3>
            {subtitle && <p className="text-xs text-charcoal-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-charcoal-muted hover:text-charcoal hover:bg-[var(--surface-hover)] transition-colors min-h-[44px] min-w-[44px]"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto overflow-x-hidden flex-1 space-y-4">
          {children}
        </div>
    </AnimatedOverlay>
  );
};
