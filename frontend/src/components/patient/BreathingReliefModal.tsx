import React, { useState, useEffect } from 'react';
import { Wind } from 'lucide-react';
import { ModalShell } from '../shared';

interface BreathingReliefModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BreathingReliefModal: React.FC<BreathingReliefModalProps> = ({
  isOpen,
  onClose,
}) => {
  // Stages: 'inhale' (4s), 'hold' (7s), 'exhale' (8s)
  const [breathState, setBreathState] = useState<{
    phase: 'inhale' | 'hold' | 'exhale';
    secondsLeft: number;
    cyclesCompleted: number;
  }>({
    phase: 'inhale',
    secondsLeft: 4,
    cyclesCompleted: 0,
  });
  const [isActive, setIsActive] = useState<boolean>(true);

  const { phase, secondsLeft, cyclesCompleted } = breathState;

  // Reset timer and cycle state cleanly whenever modal opens or closes
  useEffect(() => {
    setBreathState({
      phase: 'inhale',
      secondsLeft: 4,
      cyclesCompleted: 0,
    });
    setIsActive(true);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isActive) return;

    const timer = setInterval(() => {
      setBreathState((prev) => {
        if (prev.secondsLeft > 1) {
          return {
            ...prev,
            secondsLeft: prev.secondsLeft - 1,
          };
        }

        if (prev.phase === 'inhale') {
          return {
            ...prev,
            phase: 'hold',
            secondsLeft: 7,
          };
        }
        if (prev.phase === 'hold') {
          return {
            ...prev,
            phase: 'exhale',
            secondsLeft: 8,
          };
        }
        return {
          phase: 'inhale',
          secondsLeft: 4,
          cyclesCompleted: prev.cyclesCompleted + 1,
        };
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen, isActive]);

  const getPhaseInstructions = () => {
    switch (phase) {
      case 'inhale':
        return {
          title: 'Inhale Slowly',
          instruction: 'Breathe in gently through your nose, letting your belly expand.',
          color: 'from-[var(--primary)] to-[var(--accent-tertiary)]',
          scale: 'scale-105',
          ring: 'ring-[var(--accent-soft)]',
        };
      case 'hold':
        return {
          title: 'Hold Gently',
          instruction: 'Pause and retain your breath comfortably. Keep shoulders relaxed and soft.',
          color: 'from-[var(--butter-strong)] to-[var(--peach-accent)]',
          scale: 'scale-110',
          ring: 'ring-[var(--butter-fill)]',
        };
      case 'exhale':
        return {
          title: 'Exhale Slowly',
          instruction: 'Release all air gently through your mouth with a slow, smooth breath out.',
          color: 'from-[var(--accent-tertiary)] to-[var(--primary)]',
          scale: 'scale-95',
          ring: 'ring-[var(--powder-blue-fill)]',
        };
    }
  };

  const meta = getPhaseInstructions();

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      maxWidthClassName="max-w-md"
      icon={<Wind className="w-4 h-4" aria-hidden="true" />}
      title="Calming 4-7-8 Breathing"
      subtitle="Hot flash & stress relief"
      footer={
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setIsActive(!isActive)}
            className="mc-press px-5 py-2.5 min-h-[44px] bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] rounded-full text-xs font-semibold border border-[var(--border-subtle)] transition-colors flex-1 sm:flex-none cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            {isActive ? 'Pause' : 'Resume'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="mc-press px-6 py-2.5 min-h-[44px] bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] rounded-full text-xs font-semibold transition-colors flex-1 sm:flex-none shadow-warm-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            Done
          </button>
        </div>
      }
    >
      <div className="text-center space-y-5">
        <p className="text-xs text-[var(--text-secondary)] text-pretty">
          A simple, rhythmic breathing exercise to help calm sudden heat, ease heart racing, and relax your nervous system.
        </p>

        {/* Pulsing Breathing Circle */}
        <div className="py-5 flex items-center justify-center">
          <div
            className={`w-44 h-44 rounded-full bg-gradient-to-tr ${meta.color} p-1 shadow-warm-md transition-all duration-1000 ease-out flex items-center justify-center ring-8 ${meta.ring} ${meta.scale}`}
          >
            <div className="w-full h-full bg-[var(--card-bg)] rounded-full flex flex-col items-center justify-center p-4">
              <span className="text-3xl font-serif font-bold text-[var(--text-primary)] tracking-tight tabular-nums">
                {secondsLeft}s
              </span>
              <span className="text-xs font-semibold text-[var(--primary)] mt-1">
                {meta.title}
              </span>
            </div>
          </div>
        </div>

        {/* Instructions */}
        <div className="bg-[var(--surface-tint)] p-4 rounded-2xl border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] space-y-1">
          <p className="font-medium text-[var(--text-primary)] text-pretty">{meta.instruction}</p>
          <div className="text-xs text-[var(--text-secondary)] pt-1 tabular-nums">
            Cycles Completed: <strong className="text-[var(--primary)]">{cyclesCompleted}</strong> (4 cycles recommended)
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
