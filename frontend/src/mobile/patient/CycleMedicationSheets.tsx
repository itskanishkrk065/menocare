import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useMobileChrome } from '../MobileRoot';
import { useHaptics } from '../controls';
import {
  DangerButton,
  FactList,
  Field,
  PrimaryButton,
  SecondaryButton,
  SelectField,
  FIELD_CONTROL_CLASS,
  sentenceCase,
  type Fact,
} from './ui';

export function isTakenToday(med: any): boolean {
  return Boolean(med?.is_taken_today || med?.taken_today);
}

/** "HRT", "Supplement", "Bone Density"... as the desktop medication list words it. */
export function formatCategory(category?: string | null): string {
  const key = String(category || 'hrt').toLowerCase();
  if (key === 'hrt') return 'Hormone therapy (HRT)';
  if (key === 'non_hormonal') return 'Non-hormonal';
  if (key === 'supplement') return 'Supplement';
  return (
    key
      .split('_')
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
      .join(' ') || '—'
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Detail: everything about one medication, and the row's actions for a keyboard or a finger       */
/* ---------------------------------------------------------------------------------------------- */

export const MedicationDetailSheet: React.FC<{
  med: any;
  taken: boolean;
  onToggle: () => void;
  onRemove: (med: any) => Promise<boolean>;
}> = ({ med, taken, onToggle, onRemove }) => {
  const { closeSheet } = useMobileChrome();
  const vibrate = useHaptics();
  const [shownTaken, setShownTaken] = useState(taken);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows: Fact[] = [
    { label: 'Dosage', value: med.dosage || '—' },
    { label: 'How often', value: med.frequency ? sentenceCase(med.frequency) : '—' },
    { label: 'Type', value: formatCategory(med.category) },
  ];
  if (med.instructions) {
    rows.push({
      label: 'Instructions',
      value: (
        <span className="font-normal text-right block max-w-[210px] text-[var(--text-primary)]">{String(med.instructions)}</span>
      ),
    });
  }

  const confirmRemove = async () => {
    setRemoving(true);
    setError(null);
    const ok = await onRemove(med);
    if (ok) closeSheet();
    else {
      setRemoving(false);
      setError('Could not remove it. Please try again.');
    }
  };

  return (
    <div>
      <FactList rows={rows} />

      <div className="mt-5 space-y-2.5">
        <PrimaryButton
          className="w-full"
          onClick={() => {
            setShownTaken((value) => !value);
            onToggle();
          }}
        >
          {shownTaken ? 'Undo taken' : 'Mark as taken today'}
        </PrimaryButton>

        {confirming ? (
          <div
            className="rounded-2xl p-4 border border-[var(--urgent-border)]"
            style={{ background: 'var(--blush-fill)' }}
            role="group"
            aria-label={`Remove ${med.name}`}
          >
            <p className="text-[15px] font-semibold text-[var(--text-primary)] m-0">Remove {med.name}?</p>
            <p className="text-[13px] leading-snug text-[var(--text-secondary)] mt-1 mb-0">
              This takes it off your daily list. You can undo straight after, or add it again later.
            </p>
            <div className="flex gap-2.5 mt-3.5">
              <SecondaryButton className="flex-1" onClick={() => setConfirming(false)}>
                Keep it
              </SecondaryButton>
              <DangerButton className="flex-1" disabled={removing} onClick={() => void confirmRemove()}>
                {removing ? 'Removing…' : 'Remove'}
              </DangerButton>
            </div>
          </div>
        ) : (
          <SecondaryButton
            className="w-full"
            onClick={() => {
              vibrate('light');
              setConfirming(true);
            }}
          >
            <Trash2 className="w-[16px] h-[16px]" aria-hidden="true" />
            Remove this medication
          </SecondaryButton>
        )}

        {error ? (
          <p role="alert" className="text-[13px] font-semibold text-[var(--blush-text)] m-0">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Add: the same five fields the desktop form sends                                                */
/* ---------------------------------------------------------------------------------------------- */

const FREQUENCY_OPTIONS: { value: string; label: string }[] = [
  { value: 'daily', label: 'Once a day' },
  { value: 'twice_daily', label: 'Twice a day' },
  { value: 'cyclical_14d', label: 'Cyclical, 14 days a month' },
  { value: 'weekly_patch', label: 'Twice-weekly patch' },
];

const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'hrt', label: 'Hormone therapy (HRT)' },
  { value: 'non_hormonal', label: 'Non-hormonal' },
  { value: 'supplement', label: 'Supplement' },
];

export const AddMedicationSheet: React.FC<{ onSaved: (created: any) => void }> = ({ onSaved }) => {
  const { closeSheet, showToast } = useMobileChrome();
  const vibrate = useHaptics();
  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('daily');
  const [category, setCategory] = useState('hrt');
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!name.trim() || !dosage.trim()) {
      setError('Give it a name and a dosage so it shows properly on your list.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const savedName = name.trim();
      const medication = await api.createMedication({
        name: savedName,
        dosage: dosage.trim(),
        frequency,
        category,
        instructions: instructions.trim() || undefined,
      });
      vibrate('success');
      closeSheet(() => {
        onSaved(medication);
        showToast(`${savedName} saved.`);
      });
    } catch (err: any) {
      setError(err?.message || 'Could not save that medication. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4 pt-1">
      <Field id="med-name" label="Name" hint="As it is written on the pack.">
        <input
          id="med-name"
          type="text"
          required
          autoComplete="off"
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Micronized progesterone"
          className={FIELD_CONTROL_CLASS}
        />
      </Field>

      <Field id="med-dosage" label="Dose">
        <input
          id="med-dosage"
          type="text"
          required
          autoComplete="off"
          maxLength={120}
          value={dosage}
          onChange={(event) => setDosage(event.target.value)}
          placeholder="e.g. 100 mg capsule"
          className={FIELD_CONTROL_CLASS}
        />
      </Field>

      <Field id="med-frequency" label="How often">
        <SelectField id="med-frequency" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
          {FREQUENCY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
      </Field>

      <Field id="med-category" label="Type">
        <SelectField id="med-category" value={category} onChange={(event) => setCategory(event.target.value)}>
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>
      </Field>

      <Field id="med-instructions" label="Instructions" hint="Optional. Shown on the medication's detail page.">
        <input
          id="med-instructions"
          type="text"
          autoComplete="off"
          maxLength={500}
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
          placeholder="e.g. Take with food in the evening"
          className={FIELD_CONTROL_CLASS}
        />
      </Field>

      {error ? (
        <p role="alert" className="text-[13.5px] leading-snug font-semibold text-[var(--blush-text)] m-0">
          {error}
        </p>
      ) : null}

      <PrimaryButton type="submit" className="w-full" disabled={submitting} haptic={null}>
        {submitting ? 'Saving…' : 'Save medication'}
      </PrimaryButton>
    </form>
  );
};
