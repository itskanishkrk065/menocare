import React, { useState, useEffect, useMemo } from 'react';
import { FlaskConical, Search, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';

interface DiagnosticsHubProps {
  patients: any[];
  onSelectPatient: (patientId: string) => void;
}

interface PatientLabEntry {
  patientId: string;
  patientName: string;
  strawStage: string;
  report: any;
}

export const DiagnosticsHub: React.FC<DiagnosticsHubProps> = ({ patients = [], onSelectPatient }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'flagged' | 'pending'>('all');
  const [labEntries, setLabEntries] = useState<PatientLabEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadAllLabs = async () => {
      if (patients.length === 0) {
        setLabEntries([]);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      try {
        const results = await Promise.all(
          patients.map(async (p) => {
            const pid = p.patient_id || p.id;
            const reports = await api.listLabReports(pid).catch(() => []);
            return (reports || []).map((report: any) => ({
              patientId: pid,
              patientName: p.full_name || 'Patient',
              strawStage: p.straw_stage || '',
              report,
            }));
          })
        );
        if (active) {
          const flat = results.flat().sort((a, b) =>
            String(b.report.report_date || '').localeCompare(String(a.report.report_date || ''))
          );
          setLabEntries(flat);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    loadAllLabs();
    return () => {
      active = false;
    };
  }, [patients]);

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return labEntries.filter(({ patientName, report }) => {
      const hasFlagged = (report.analytes || []).some(
        (a: any) => a.flag === 'high' || a.flag === 'low'
      );
      if (statusFilter === 'flagged' && !hasFlagged) return false;
      if (statusFilter === 'pending' && report.status === 'verified') return false;
      if (!q) return true;
      return (
        patientName.toLowerCase().includes(q) ||
        (report.file_name || '').toLowerCase().includes(q) ||
        (report.analytes || []).some((a: any) =>
          (a.analyte_name || '').toLowerCase().includes(q)
        )
      );
    });
  }, [labEntries, searchTerm, statusFilter]);

  return (
    <div className="space-y-5">
      <div
        className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-4"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <h1 className="font-serif text-xl sm:text-2xl font-normal text-[var(--text-primary)]">
              Laboratory &amp; Biomarker Results ({labEntries.length})
            </h1>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search patient or analyte"
              placeholder="Search patient or analyte…"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { id: 'all', label: `All Reports (${labEntries.length})` },
            {
              id: 'flagged',
              label: `Out of Range (${labEntries.filter((e) =>
                (e.report.analytes || []).some((a: any) => a.flag === 'high' || a.flag === 'low')
              ).length})`,
            },
            {
              id: 'pending',
              label: `Awaiting Verification (${labEntries.filter((e) => e.report.status !== 'verified').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`px-3 py-1.5 rounded-xl font-medium transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[var(--primary)] text-white'
                  : 'bg-[var(--surface-secondary)] text-charcoal-muted border border-[var(--card-border)] hover:text-charcoal'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="bg-[var(--card-bg)] rounded-2xl p-12 text-center text-xs text-charcoal-muted border border-[var(--card-border)]">
          Loading patient laboratory reports...
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="bg-[var(--card-bg)] rounded-2xl p-12 text-center border border-[var(--card-border)] space-y-2">
          <FlaskConical className="w-8 h-8 text-charcoal-light mx-auto" />
          <p className="text-sm font-medium text-charcoal">No laboratory reports found</p>
          <p className="text-xs text-charcoal-muted">
            Uploaded and verified hormone, thyroid, or metabolic panels from linked patients will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredEntries.map(({ patientId, patientName, report }) => {
            const isVerified = report.status === 'verified';
            return (
              <div
                key={report.id}
                className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3 border-b border-[var(--card-border)] pb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] truncate">
                        {patientName}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          isVerified
                            ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                            : 'bg-[var(--peach-fill)] text-peach'
                        }`}
                      >
                        {isVerified ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                        {isVerified ? 'Verified' : 'Pending Review'}
                      </span>
                    </div>
                    <p className="text-xs text-charcoal-muted truncate mt-0.5">
                      {report.file_name || 'Lab Report'} · {report.report_date || 'Date pending'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectPatient(patientId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline shrink-0"
                  >
                    <span>Open Chart</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {report.analytes && report.analytes.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {report.analytes.map((a: any, idx: number) => {
                      const isFlagged = a.flag === 'high' || a.flag === 'low';
                      const refText =
                        a.reference_range_low != null && a.reference_range_high != null
                          ? `${a.reference_range_low}–${a.reference_range_high}`
                          : a.reference_range || '';
                      return (
                        <div
                          key={a.id || idx}
                          className={`p-2.5 rounded-xl border ${
                            isFlagged
                              ? 'bg-[var(--peach-fill)]/60 border-[var(--peach-accent)]/50'
                              : 'bg-[var(--surface-secondary)] border-[var(--card-border)]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-charcoal-muted font-medium">
                            <span className="truncate">{a.analyte_name}</span>
                            {isFlagged && (
                              <span className="uppercase font-semibold text-peach ml-1">
                                {a.flag}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-charcoal tabular-nums mt-0.5">
                            {a.numeric_value} <span className="text-xs font-normal">{a.unit}</span>
                          </p>
                          {refText && (
                            <p className="text-[11px] text-charcoal-light mt-0.5">Ref: {refText}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-charcoal-muted">No extracted analytes recorded.</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
