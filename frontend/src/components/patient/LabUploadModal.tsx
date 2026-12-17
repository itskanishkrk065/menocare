import React, { useEffect, useState } from 'react';
import { Upload, CheckCircle2, ShieldCheck, AlertCircle, FileText, Plus, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { ModalShell } from '../shared';

interface LabUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified: (newAlerts: any[]) => void;
}

const ALLOWED_LAB_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff'];

function isAllowedLabFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_LAB_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function parseOptionalBound(val: any): number | null {
  if (val === '' || val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const trimmed = String(val).trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export const LabUploadModal: React.FC<LabUploadModalProps> = ({ isOpen, onClose, onVerified }) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [reportData, setReportData] = useState<any | null>(null);
  const [analytes, setAnalytes] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Start every open from a clean slate: clears the previous file, OCR result, editable rows,
  // and any error whenever the modal closes or is reopened.
  useEffect(() => {
    setSelectedFile(null);
    setIsDragging(false);
    setIsProcessing(false);
    setReportData(null);
    setAnalytes([]);
    setError(null);
    setIsSaving(false);
  }, [isOpen]);

  const selectValidFile = (file: File) => {
    if (!isAllowedLabFile(file)) {
      setError('Unsupported file type. Please choose a PDF or image (PNG, JPG, TIFF).');
      return;
    }
    setSelectedFile(file);
    setError(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      selectValidFile(e.target.files[0]);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) {
      selectValidFile(dropped);
    }
  };

  const handleUploadAndOCR = async () => {
    if (!selectedFile) return;
    setIsProcessing(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const res = await api.uploadLabReport(formData);
      setReportData(res);
      setAnalytes(
        (res.analytes || []).map((a: any) => ({
          ...a,
          analyte_name: a.analyte_name ?? '',
          numeric_value: a.numeric_value !== null && a.numeric_value !== undefined ? String(a.numeric_value) : '',
          unit: a.unit ?? '',
          reference_range_low:
            a.reference_range_low !== null && a.reference_range_low !== undefined
              ? String(a.reference_range_low)
              : '',
          reference_range_high:
            a.reference_range_high !== null && a.reference_range_high !== undefined
              ? String(a.reference_range_high)
              : '',
          flag: a.flag || 'normal',
        }))
      );
    } catch (err: any) {
      setError(err.message || 'Failed to extract lab report.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAnalyteChange = (index: number, field: string, val: any) => {
    setError(null);
    setAnalytes((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: val };
      return updated;
    });
  };

  const handleAddBiomarkerRow = () => {
    setError(null);
    setAnalytes((prev) => [
      ...prev,
      {
        analyte_name: '',
        numeric_value: '',
        unit: '',
        reference_range_low: '',
        reference_range_high: '',
        flag: 'normal',
      },
    ]);
  };

  const handleRemoveBiomarkerRow = (index: number) => {
    setError(null);
    setAnalytes((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleConfirmVerification = async () => {
    if (!reportData) return;

    if (analytes.length === 0) {
      setError('Add at least one biomarker row before saving to your health record.');
      return;
    }

    const validatedPayload: Array<{
      analyte_name: string;
      numeric_value: number;
      unit: string;
      reference_range_low: number | null;
      reference_range_high: number | null;
      flag: string;
    }> = [];

    for (let i = 0; i < analytes.length; i += 1) {
      const a = analytes[i];
      const name = String(a.analyte_name || '').trim();
      const rawVal = a.numeric_value;
      const trimmedVal = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();
      const parsedVal = trimmedVal === '' ? NaN : Number(trimmedVal);

      if (!name) {
        setError(`Please enter a test name for biomarker row ${i + 1}.`);
        return;
      }
      if (!Number.isFinite(parsedVal)) {
        setError(`Please enter a valid numeric value for "${name}".`);
        return;
      }

      const low = parseOptionalBound(a.reference_range_low);
      const high = parseOptionalBound(a.reference_range_high);
      if (
        (a.reference_range_low !== '' && a.reference_range_low !== null && a.reference_range_low !== undefined && low === null) ||
        (a.reference_range_high !== '' && a.reference_range_high !== null && a.reference_range_high !== undefined && high === null)
      ) {
        setError(`Reference range bounds for "${name}" must be valid numbers.`);
        return;
      }

      validatedPayload.push({
        analyte_name: name,
        numeric_value: parsedVal,
        unit: String(a.unit || '').trim(),
        reference_range_low: low,
        reference_range_high: high,
        flag: a.flag || 'normal',
      });
    }

    setIsSaving(true);
    setError(null);

    try {
      const res = await api.verifyLabReport(reportData.id, validatedPayload);
      onVerified(res.new_alerts_triggered || []);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to verify lab report.');
    } finally {
      setIsSaving(false);
    }
  };

  const footerContent = !reportData ? (
    selectedFile ? (
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={() => {
            setSelectedFile(null);
            setError(null);
          }}
          className="mc-press min-h-[44px] h-11 sm:h-10 px-4 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] rounded-full transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={isProcessing}
          onClick={handleUploadAndOCR}
          className="mc-press min-h-[44px] h-11 sm:h-10 px-5 text-xs font-semibold text-[var(--text-on-accent)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] rounded-full shadow-warm-xs disabled:opacity-50 inline-flex items-center gap-2 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
        >
          {isProcessing ? <span>Reading document…</span> : <span>Extract Lab Values</span>}
        </button>
      </div>
    ) : undefined
  ) : (
    <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
      <button
        type="button"
        onClick={() => {
          setReportData(null);
          setSelectedFile(null);
          setAnalytes([]);
          setError(null);
        }}
        className="mc-press min-h-[44px] h-11 sm:h-10 px-4 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] rounded-full transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
      >
        Upload Another File
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={handleConfirmVerification}
        className="mc-press min-h-[44px] h-11 sm:h-10 px-5 text-xs font-semibold text-[var(--text-on-accent)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] rounded-full shadow-warm-xs disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
      >
        {isSaving ? <span>Saving…</span> : <span>Save to Health Record</span>}
      </button>
    </div>
  );

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      maxWidthClassName="max-w-2xl"
      icon={<FileText className="w-4 h-4" aria-hidden="true" />}
      title="Upload Blood Test & Lab Report"
      subtitle={
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>Private &amp; Secure · Kept confidential for your doctor.</span>
        </span>
      }
      footer={footerContent}
    >
      <div className="space-y-5">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] rounded-xl text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!reportData ? (
          /* Upload Dropzone with Drag & Drop */
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-colors ${
              isDragging
                ? 'border-[var(--primary)] bg-[var(--accent-wash)]'
                : 'border-[var(--border-subtle)] hover:border-[var(--primary)] bg-[var(--surface-tint)]'
            }`}
          >
            <input
              type="file"
              id="labFileInput"
              accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff"
              onChange={handleFileChange}
              className="hidden"
            />
            <label htmlFor="labFileInput" className="cursor-pointer flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--primary)] flex items-center justify-center mb-3">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <span className="text-sm font-semibold text-[var(--text-primary)] break-all">
                {selectedFile
                  ? selectedFile.name
                  : isDragging
                  ? 'Drop your lab report here'
                  : 'Select or drop blood test report'}
              </span>
              <span className="text-xs text-[var(--text-secondary)] mt-1 max-w-sm">
                Supports PDFs or clear photos of hormone panels (FSH, Estradiol, TSH, Ferritin, etc.)
              </span>
            </label>
          </div>
        ) : (
          /* Interactive Verification Table */
          <div className="space-y-4">
            <div className="bg-[var(--accent-wash)] border border-[var(--accent-border)] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--primary)]">
              <div className="flex items-start sm:items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <span>
                  {analytes.length > 0 ? (
                    <>
                      Extracted <strong className="tabular-nums">{analytes.length}</strong>{' '}
                      {analytes.length === 1 ? 'parameter' : 'parameters'}. Please review or add values before saving.
                    </>
                  ) : (
                    'No markers were extracted automatically. Use "+ Add Biomarker" below to enter your results.'
                  )}
                </span>
              </div>
              <span className="font-semibold text-[var(--text-primary)] truncate max-w-full sm:max-w-[200px]">
                {reportData.file_name}
              </span>
            </div>

            <div className="border border-[var(--border-subtle)] rounded-2xl overflow-hidden bg-[var(--card-bg)] shadow-warm-xs">
              <div className="overflow-x-auto overflow-y-auto max-h-[45vh] sm:max-h-[48vh] overflow-touch">
                <table className="w-full min-w-[620px] divide-y divide-[var(--border-hairline)] text-xs">
                  <thead className="bg-[var(--surface-tint)] font-semibold text-[var(--text-primary)] sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Test Name</th>
                      <th className="px-3 py-2.5 text-left">Value</th>
                      <th className="px-3 py-2.5 text-left">Unit</th>
                      <th className="px-3 py-2.5 text-left">Ref. Range</th>
                      <th className="px-3 py-2.5 text-left">Status</th>
                      <th className="px-2 py-2.5 text-right w-10">
                        <span className="sr-only">Remove</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {analytes.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-[var(--text-muted)]">
                          No biomarker rows yet. Click &ldquo;+ Add Biomarker&rdquo; below to add a marker manually.
                        </td>
                      </tr>
                    ) : (
                      analytes.map((item, idx) => (
                        <tr key={idx} className="hover:bg-[var(--surface-tint)] transition-colors">
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={item.analyte_name}
                              onChange={(e) => handleAnalyteChange(idx, 'analyte_name', e.target.value)}
                              placeholder="e.g. FSH"
                              aria-label={`Test name row ${idx + 1}`}
                              className="w-32 bg-[var(--input)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 font-semibold text-[var(--text-primary)] text-xs focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              step="any"
                              value={item.numeric_value}
                              onChange={(e) => handleAnalyteChange(idx, 'numeric_value', e.target.value)}
                              placeholder="0.0"
                              aria-label={`Value row ${idx + 1}`}
                              className="w-20 bg-[var(--input)] border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-semibold text-[var(--text-primary)] text-xs tabular-nums focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                            />
                          </td>
                          <td className="px-3 py-2 text-[var(--text-secondary)]">
                            <input
                              type="text"
                              value={item.unit}
                              onChange={(e) => handleAnalyteChange(idx, 'unit', e.target.value)}
                              placeholder="mIU/mL"
                              aria-label={`Unit row ${idx + 1}`}
                              className="w-20 bg-[var(--input)] border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                            />
                          </td>
                          <td className="px-3 py-2 text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                step="any"
                                value={item.reference_range_low}
                                onChange={(e) => handleAnalyteChange(idx, 'reference_range_low', e.target.value)}
                                placeholder="Low"
                                aria-label={`Reference low row ${idx + 1}`}
                                className="w-16 bg-[var(--input)] border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] tabular-nums focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              />
                              <span className="text-[var(--text-muted)]" aria-hidden="true">–</span>
                              <input
                                type="number"
                                step="any"
                                value={item.reference_range_high}
                                onChange={(e) => handleAnalyteChange(idx, 'reference_range_high', e.target.value)}
                                placeholder="High"
                                aria-label={`Reference high row ${idx + 1}`}
                                className="w-16 bg-[var(--input)] border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] tabular-nums focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={item.flag}
                              onChange={(e) => handleAnalyteChange(idx, 'flag', e.target.value)}
                              aria-label={`Status row ${idx + 1}`}
                              className={`px-2.5 py-1.5 rounded-full text-xs font-semibold border focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                                item.flag === 'critical'
                                  ? 'bg-[var(--blush-fill)] text-[var(--blush-text)] border-[var(--status-error)]'
                                  : item.flag === 'high'
                                  ? 'bg-[var(--blush-fill)] text-[var(--blush-text)] border-[var(--urgent-border)]'
                                  : item.flag === 'low'
                                  ? 'bg-[var(--butter-fill)] text-[var(--butter-text)] border-[var(--caution-border)]'
                                  : 'bg-[var(--accent-soft)] text-[var(--primary)] border-[var(--accent-border)]'
                              }`}
                            >
                              <option value="normal">Normal</option>
                              <option value="high">High</option>
                              <option value="low">Low</option>
                              <option value="critical">Critical</option>
                            </select>
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveBiomarkerRow(idx)}
                              aria-label={`Remove row ${idx + 1}`}
                              className="min-w-[40px] min-h-[40px] rounded-full text-[var(--text-muted)] hover:text-[var(--blush-text)] hover:bg-[var(--blush-fill)] inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-start">
              <button
                type="button"
                onClick={handleAddBiomarkerRow}
                className="mc-press min-h-[40px] px-4 py-2 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--primary)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Biomarker</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
