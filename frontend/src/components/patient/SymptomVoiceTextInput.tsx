import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Activity,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Plus,
  X,
  RefreshCw,
  Edit3,
  Check,
  ChevronDown,
} from 'lucide-react';
import { api } from '../../api/client';

interface SymptomVoiceTextInputProps {
  assessmentId?: string;
  onConfirmed?: (confirmedCategories: any[]) => void;
  className?: string;
  disabled?: boolean;
}

export const SymptomVoiceTextInput: React.FC<SymptomVoiceTextInputProps> = ({
  assessmentId,
  onConfirmed,
  className = '',
  disabled = false,
}) => {
  // Input Modes & States
  const [inputMode, setInputMode] = useState<'text' | 'voice'>('text');
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Classification States
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [extractionResult, setExtractionResult] = useState<any | null>(null);
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [rejectedCodes, setRejectedCodes] = useState<Set<string>>(new Set());
  const [manuallyAddedCodes, setManuallyAddedCodes] = useState<Set<string>>(new Set());

  // Full Taxonomy for manual selection
  const [allTaxonomy, setAllTaxonomy] = useState<any[]>([]);
  const [showTaxonomyPicker, setShowTaxonomyPicker] = useState(false);
  const [searchTaxonomy, setSearchTaxonomy] = useState('');

  // Confirmation state
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmedSuccess, setConfirmedSuccess] = useState(false);

  // Web Speech API recognition reference
  const recognitionRef = useRef<any>(null);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    // Check Web Speech API support
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechSupported(false);
    }

    // Load taxonomy
    api.getSymptomTaxonomy().then((res) => {
      if (res?.categories) {
        setAllTaxonomy(res.categories);
      }
    }).catch(() => {});

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  // Stop active recording if component becomes disabled
  useEffect(() => {
    if (disabled && isRecording) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }, [disabled, isRecording]);

  // Voice Recording Toggle
  const startRecording = () => {
    if (disabled) return;
    setVoiceError(null);
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError('Speech recognition is not supported in this browser. Please type below.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      let accumulated = inputText ? inputText + ' ' : '';

      recognition.onstart = () => {
        setIsRecording(true);
        setRecordingSeconds(0);
        timerRef.current = setInterval(() => {
          setRecordingSeconds((prev) => prev + 1);
        }, 1000);
      };

      recognition.onresult = (event: any) => {
        let finalTrans = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTrans += event.results[i][0].transcript + ' ';
          }
        }
        if (finalTrans) {
          accumulated += finalTrans;
          setInputText(accumulated.trim());
        }
      };

      recognition.onerror = (event: any) => {
        setVoiceError(`Microphone notice: ${event.error}. You can also type directly.`);
        stopRecording();
      };

      recognition.onend = () => {
        setIsRecording(false);
        if (timerRef.current) clearInterval(timerRef.current);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e: any) {
      setVoiceError('Could not access microphone. Please grant permission or type below.');
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
  };

  // Analyze free text or reviewed voice transcript
  const handleAnalyze = async () => {
    if (disabled || !inputText.trim()) return;
    setVoiceError(null);
    setIsAnalyzing(true);
    setExtractionResult(null);
    setConfirmedSuccess(false);

    try {
      const res = await api.classifySymptoms({
        text: inputText,
        input_method: inputMode,
        reviewed_transcript: inputMode === 'voice' ? inputText : undefined,
        assessment_id: assessmentId,
      });

      setExtractionResult(res);

      // Preselect non-negated candidate categories with high confidence
      const preselected = new Set<string>();
      const rejected = new Set<string>();

      (res.candidates || []).forEach((c: any) => {
        if (c.preselect && !c.is_negated) {
          preselected.add(c.category_code);
        } else {
          rejected.add(c.category_code);
        }
      });

      setSelectedCodes(preselected);
      setRejectedCodes(rejected);
      setManuallyAddedCodes(new Set());
    } catch (err: any) {
      setVoiceError(err.message || 'Classification service encountered an error.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Toggle category checkbox
  const toggleCandidate = (code: string) => {
    if (disabled) return;
    setConfirmedSuccess(false);
    const wasSelected = selectedCodes.has(code);
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (wasSelected) {
        next.delete(code);
      } else {
        next.add(code);
      }
      return next;
    });
    setRejectedCodes((prev) => {
      const next = new Set(prev);
      if (wasSelected) {
        next.add(code);
      } else {
        next.delete(code);
      }
      return next;
    });
  };

  // Manually add from taxonomy
  const handleAddManualCategory = (code: string) => {
    if (disabled) return;
    setConfirmedSuccess(false);
    setSelectedCodes((prev) => new Set(prev).add(code));
    setManuallyAddedCodes((prev) => new Set(prev).add(code));
    setRejectedCodes((prev) => {
      const next = new Set(prev);
      next.delete(code);
      return next;
    });
    setShowTaxonomyPicker(false);
    setSearchTaxonomy('');
  };

  // Confirm final symptom selections
  const handleConfirm = async () => {
    if (disabled || !extractionResult?.extraction_id) return;
    setVoiceError(null);
    setIsConfirming(true);

    try {
      const confirmedList = Array.from(selectedCodes);
      const rejectedList = Array.from(rejectedCodes);
      const addedList = Array.from(manuallyAddedCodes);

      const res = await api.confirmSymptoms(extractionResult.extraction_id, {
        confirmed_codes: confirmedList,
        rejected_codes: rejectedList,
        added_codes: addedList,
      });

      setConfirmedSuccess(true);
      if (onConfirmed) {
        onConfirmed(res.confirmed_categories || []);
      }
    } catch (err: any) {
      setVoiceError(err.message || 'Failed to confirm structured symptom records.');
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div
      className={`p-4 bg-[var(--card-bg)] rounded-2xl border border-[var(--border-subtle)] shadow-warm-sm space-y-4 ${
        disabled ? 'opacity-65' : ''
      } ${className}`}
    >
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)] shrink-0">
            <Activity className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Describe Any Additional Symptoms
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Speak or type in your own words. MenoCare will identify and ask you to confirm.
            </p>
          </div>
        </div>

        {/* Input Mode Toggle */}
        <div className="flex items-center bg-[var(--surface-secondary)] p-1 rounded-xl border border-[var(--border-hairline)] text-xs">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setVoiceError(null);
              setInputMode('text');
            }}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
              inputMode === 'text'
                ? 'bg-[var(--card-bg)] text-[var(--text-primary)] font-semibold shadow-warm-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Type</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setVoiceError(null);
              setInputMode('voice');
            }}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
              inputMode === 'voice'
                ? 'bg-[var(--primary)] text-[var(--text-on-accent)] font-semibold shadow-warm-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Speak</span>
          </button>
        </div>
      </div>

      {/* Voice Recording Control Bar (When Voice mode is active) */}
      {inputMode === 'voice' && (
        <div className="p-3.5 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={disabled || !speechSupported}
              onClick={isRecording ? stopRecording : startRecording}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-warm-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isRecording
                  ? 'bg-[var(--blush-strong)] text-[var(--text-on-accent)] animate-pulse'
                  : 'bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)]'
              }`}
            >
              {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            <div>
              <span className="text-xs font-bold text-[var(--text-primary)] block">
                {!speechSupported
                  ? 'Voice dictation is unavailable in this browser'
                  : isRecording
                  ? 'Listening to your symptoms...'
                  : 'Tap microphone to start recording'}
              </span>
              <span className="text-[10.5px] text-[var(--text-secondary)]">
                {isRecording
                  ? `Recording in progress (${recordingSeconds}s) — speak naturally`
                  : 'Your words will appear in the editable box below for your review'}
              </span>
            </div>
          </div>

          {isRecording && (
            <button
              type="button"
              onClick={stopRecording}
              className="min-h-[36px] px-3 py-1.5 bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-xs font-semibold rounded-lg hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              Done Speaking
            </button>
          )}
        </div>
      )}

      {/* Error / Notice Display */}
      {voiceError && (
        <div
          role="alert"
          className="p-3 bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-xs rounded-xl flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{voiceError}</span>
        </div>
      )}

      {/* Text / Editable Transcript Input Area */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-medium">
          <span>{inputMode === 'voice' ? 'Review & Edit Your Voice Transcript:' : 'Your description:'}</span>
          {inputText && !disabled && (
            <button
              type="button"
              onClick={() => {
                setInputText('');
                setExtractionResult(null);
                setConfirmedSuccess(false);
                setVoiceError(null);
              }}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          rows={3}
          disabled={disabled}
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            setConfirmedSuccess(false);
          }}
          placeholder={
            disabled
              ? 'Click "Edit Today\'s Answers" to add or update symptoms.'
              : inputMode === 'voice'
              ? 'Spoken words will appear here. You can edit any transcription typos before analyzing...'
              : 'e.g., I have been waking up soaked in night sweats, feeling anxious in the morning, but no daytime hot flashes.'
          }
          className="w-full p-3 bg-[var(--surface-tint)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-all shadow-warm-sm disabled:cursor-not-allowed"
        />
      </div>

      {/* Analyze Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-[10.5px] text-[var(--text-muted)]">
          Supports multiple symptoms, negation (e.g. &ldquo;no chills&rdquo;), and informal phrases.
        </span>
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={disabled || !inputText.trim() || isAnalyzing}
          className="min-h-[38px] px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold shadow-warm-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          {isAnalyzing ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Analyzing description...</span>
            </>
          ) : (
            <>
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Analyze &amp; Suggest Categories</span>
            </>
          )}
        </button>
      </div>

      {/* Classification Candidate Review & Confirmation Panel */}
      {extractionResult && (
        <div className="p-4 bg-[var(--surface-tint)] rounded-xl border border-[var(--accent-border)] space-y-3.5 mt-3 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <h4 className="text-xs font-bold text-[var(--text-primary)]">
                Suggested Symptoms (Please Confirm or Adjust)
              </h4>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--card-bg)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
              {extractionResult.model_version}
            </span>
          </div>

          {/* Clarification prompt if model detected ambiguity */}
          {extractionResult.clarification_requested && extractionResult.clarification_prompt && (
            <div className="p-3 bg-[var(--butter-fill)] border border-[var(--caution-border)] text-[var(--butter-text)] text-xs rounded-xl flex items-start gap-2">
              <HelpCircle className="w-4 h-4 text-[var(--butter-strong)] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <span className="font-semibold block">Clarification Needed:</span>
                <p className="text-[11px] leading-relaxed">{extractionResult.clarification_prompt}</p>
              </div>
            </div>
          )}

          {/* Candidate Checkbox List */}
          {extractionResult.candidates && extractionResult.candidates.length > 0 ? (
            <div className="space-y-2">
              {extractionResult.candidates.map((c: any) => {
                const isChecked = selectedCodes.has(c.category_code);
                return (
                  <label
                    key={c.category_code}
                    className={`flex items-start justify-between gap-2 p-3 rounded-xl border transition-all ${
                      disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      isChecked
                        ? 'bg-[var(--card-bg)] border-[var(--primary)] shadow-warm-sm'
                        : 'bg-[var(--card-bg)] border-[var(--border-subtle)] opacity-75'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={isChecked}
                        onChange={() => toggleCandidate(c.category_code)}
                        className="w-4 h-4 mt-0.5 accent-[var(--primary)] rounded"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">{c.category_name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                            {c.domain}
                          </span>
                          {c.is_negated && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--blush-fill)] text-[var(--blush-text)] font-semibold border border-[var(--urgent-border)]">
                              Negated / Denied
                            </span>
                          )}
                          {c.is_uncertain && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--butter-fill)] text-[var(--butter-text)] font-medium border border-[var(--caution-border)]">
                              Uncertain
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                          &ldquo;{c.context_sentence}&rdquo;
                        </p>
                      </div>
                    </div>

                    <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0 tabular-nums">
                      {Math.round(c.confidence_score * 100)}% match
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)] italic py-1">
              No specific taxonomy symptoms recognized in this description. You can add them manually below.
            </p>
          )}

          {/* Manually Added Categories */}
          {manuallyAddedCodes.size > 0 && (
            <div className="space-y-1.5 pt-2">
              <span className="text-[11px] font-semibold text-[var(--text-primary)] block">Manually Added by You:</span>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(manuallyAddedCodes).map((code) => {
                  const meta = allTaxonomy.find((t) => t.code === code);
                  return (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] text-xs font-semibold border border-[var(--accent-border)]"
                    >
                      <span>{meta?.name || code}</span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setConfirmedSuccess(false);
                          setSelectedCodes((s) => {
                            const next = new Set(s);
                            next.delete(code);
                            return next;
                          });
                          setManuallyAddedCodes((m) => {
                            const next = new Set(m);
                            next.delete(code);
                            return next;
                          });
                        }}
                        aria-label={`Remove ${meta?.name || code}`}
                        className="hover:text-[var(--blush-text)] cursor-pointer disabled:cursor-not-allowed"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Add Category from Full Taxonomy Button */}
          <div className="relative pt-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setShowTaxonomyPicker(!showTaxonomyPicker)}
              className="min-h-[36px] text-xs text-[var(--primary)] hover:text-[var(--text-primary)] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add another symptom from MenoCare&apos;s 30-category taxonomy</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {showTaxonomyPicker && !disabled && (
              <div className="mt-2 w-full max-h-60 overflow-y-auto p-2 bg-[var(--card-bg)] rounded-xl border border-[var(--border-subtle)] shadow-warm-lg space-y-2">
                <input
                  type="text"
                  value={searchTaxonomy}
                  onChange={(e) => setSearchTaxonomy(e.target.value)}
                  placeholder="Search taxonomy categories..."
                  className="w-full min-h-[38px] px-2.5 py-1.5 bg-[var(--surface-tint)] border border-[var(--border-subtle)] rounded-lg text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                />
                <div className="space-y-1">
                  {allTaxonomy
                    .filter(
                      (t) =>
                        !selectedCodes.has(t.code) &&
                        (t.name.toLowerCase().includes(searchTaxonomy.toLowerCase()) ||
                          t.domain.toLowerCase().includes(searchTaxonomy.toLowerCase()))
                    )
                    .map((item) => (
                      <button
                        type="button"
                        key={item.code}
                        onClick={() => handleAddManualCategory(item.code)}
                        className="w-full min-h-[40px] text-left px-2.5 py-2 rounded-lg hover:bg-[var(--accent-soft)] text-xs text-[var(--text-primary)] flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-medium">{item.name}</span>
                        <span className="text-[10px] text-[var(--text-muted)] uppercase">{item.domain}</span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Final Explicit Confirmation Action */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-[var(--border-hairline)]">
            <span className="text-[11px] text-[var(--text-secondary)]">
              {selectedCodes.size} {selectedCodes.size === 1 ? 'category' : 'categories'} selected for structured clinical record.
            </span>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={disabled || isConfirming || selectedCodes.size === 0}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold shadow-warm-md flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isConfirming ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Saving record...</span>
                </>
              ) : confirmedSuccess ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Confirmed &amp; Saved!</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Confirm These Symptoms</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
