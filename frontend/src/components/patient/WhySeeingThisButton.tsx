import React, { useState, useRef, useEffect } from 'react';
import { Info } from 'lucide-react';

interface WhySeeingThisButtonProps {
  explanation: string;
}

export const WhySeeingThisButton: React.FC<WhySeeingThisButtonProps> = ({ explanation }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Why am I seeing this?"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--page-bg)] transition-colors"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Why am I seeing this?"
          className="absolute right-0 top-9 z-40 w-64 p-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-lg text-xs text-[var(--text-primary)] space-y-1"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="font-semibold">Why am I seeing this?</div>
          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {explanation}
          </p>
        </div>
      )}
    </div>
  );
};
