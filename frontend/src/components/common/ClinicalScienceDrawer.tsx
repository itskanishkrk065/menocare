import React, { useState } from 'react';
import {
  BookOpen,
  Search,
  ShieldCheck,
  Info,
} from 'lucide-react';
import {
  CLINICAL_STANDARDS,
  SYMPTOM_TERMINOLOGY,
} from '../../utils/terminology';
import { SlideDrawer } from '../shared';

interface ClinicalScienceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ClinicalScienceDrawer: React.FC<ClinicalScienceDrawerProps> = ({
  isOpen,
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<'standards' | 'glossary'>('standards');

  const glossaryItems = Object.entries(SYMPTOM_TERMINOLOGY).map(([key, item]) => ({
    id: key,
    patientName: item.patient,
    clinicalName: item.doctor,
    description: item.patientDescription,
    clinicalContext: item.doctorDescription,
    category: 'Symptom',
  }));

  const filteredGlossary = glossaryItems.filter(
    (item) =>
      item.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.clinicalName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <SlideDrawer
      open={isOpen}
      onClose={onClose}
      widthClassName="sm:max-w-2xl"
      title="The Medical Science Behind MenoCare"
      badge={
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] text-[10.5px] font-semibold uppercase tracking-wider">
          <BookOpen className="w-3 h-3" aria-hidden="true" />
          <span>Clinical Science</span>
        </span>
      }
      subtitle="MenoCare translates validated clinical instruments into everyday language so you stay informed while your physician receives medically precise data."
      footer={
        <p className="text-center text-xs text-[var(--text-muted)]">
          MenoCare Architecture: Validated Clinical Scoring (MRS) · STRAW+10 Staging · NAMS Protocol Guidelines
        </p>
      }
    >
      <div className="space-y-5">
        {/* Subnav Toggle */}
        <div className="flex flex-wrap items-center gap-2 pb-4 border-b border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setActiveCategory('standards')}
            className={`mc-press px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
              activeCategory === 'standards'
                ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-xs'
                : 'bg-[var(--surface-tint)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] border border-[var(--border-hairline)]'
            }`}
          >
            Validated Instruments &amp; Standards
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('glossary')}
            className={`mc-press px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer tabular-nums focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
              activeCategory === 'glossary'
                ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-xs'
                : 'bg-[var(--surface-tint)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] border border-[var(--border-hairline)]'
            }`}
          >
            Medical Terminology Guide ({filteredGlossary.length})
          </button>
        </div>

        {activeCategory === 'standards' ? (
          <div className="space-y-5">
            <div className="p-4 rounded-2xl bg-[var(--accent-wash)] border border-[var(--accent-border)] text-xs text-[var(--text-primary)] leading-relaxed space-y-1">
              <span className="font-semibold text-[var(--primary)] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                Evidence-Based Clinical Foundation
              </span>
              <p className="text-[var(--text-secondary)] text-[12px]">
                Rather than relying on unverified questionnaires, MenoCare is built upon gold-standard clinical research recognized by gynaecological and endocrine societies worldwide.
              </p>
            </div>

            <div className="space-y-4">
              {CLINICAL_STANDARDS.map((std) => (
                <div
                  key={std.code}
                  className="p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] shadow-warm-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                          {std.title}
                        </h3>
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)]">
                          {std.badge}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-[var(--text-secondary)] block mt-0.5">
                        {std.scientificName}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                    {std.summary}
                  </p>

                  <div className="p-3 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)] text-[11.5px] space-y-1">
                    <span className="font-semibold text-[var(--primary)] block">
                      Why It Matters For You:
                    </span>
                    <p className="text-[var(--text-secondary)]">
                      {std.whyItMatters}
                    </p>
                  </div>

                  <div className="text-[10.5px] text-[var(--text-muted)] italic font-mono pt-1">
                    Ref: {std.citation}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Search Bar */}
            <div className="relative">
              <Search
                className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search symptom or medical term…"
                className="w-full h-10 pl-10 pr-4 bg-[var(--input)] border border-[var(--border-subtle)] rounded-full text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors shadow-warm-xs"
              />
            </div>

            <p className="text-xs text-[var(--text-secondary)]">
              How everyday sensations map directly to the medical terms your healthcare provider uses:
            </p>

            <div className="space-y-3">
              {filteredGlossary.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] shadow-warm-xs space-y-2 hover:border-[var(--accent-border)] transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <span className="font-serif text-base font-semibold text-[var(--text-primary)]">
                      {item.patientName}
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] self-start sm:self-auto">
                      {item.clinicalName}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {item.description}
                  </p>

                  {item.clinicalContext && (
                    <div className="text-[11px] text-[var(--text-muted)] border-t border-[var(--border-hairline)] pt-2 flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong className="text-[var(--text-secondary)]">Clinical Context:</strong> {item.clinicalContext}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </SlideDrawer>
  );
};
