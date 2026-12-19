import React from 'react';
import { Check } from 'lucide-react';
import { useHaptics } from '../../controls';
import { useMobileChrome } from '../../MobileRoot';

export interface PickerOption {
  key: string;
  label: string;
  /** A line under the label. */
  hint?: string;
}

/**
 * One choice from a short list, as a sheet. Picking closes the sheet: nothing here needs a second
 * look before it applies.
 */
export const PickerSheet: React.FC<{
  options: PickerOption[];
  value: string;
  /** What is being chosen, for assistive technology. */
  label: string;
  onPick: (key: string) => void;
}> = ({ options, value, label, onPick }) => {
  const vibrate = useHaptics();
  const { closeSheet } = useMobileChrome();
  return (
    <div className="mc-dr-choices" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={selected}
            className="mc-dr-choice mc-dr-choice--plain"
            data-selected={selected}
            onClick={() => {
              vibrate('light');
              onPick(option.key);
              closeSheet();
            }}
          >
            <span className="mc-dr-choice__text">
              {option.label}
              {option.hint ? <span className="mc-dr-choice__sub">{option.hint}</span> : null}
            </span>
            <Check className="mc-dr-choice__check" aria-hidden="true" style={{ visibility: selected ? 'visible' : 'hidden' }} />
          </button>
        );
      })}
    </div>
  );
};
