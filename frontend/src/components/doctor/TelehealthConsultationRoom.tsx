import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  ExternalLink,
  Link2,
  Copy,
  Save,
  Sparkles,
  Activity,
  FlaskConical,
  AlertCircle,
  Pill,
  FileText,
  CheckCircle2,
  ClipboardList,
} from 'lucide-react';
import { api } from '../../api/client';
import type { PatientOverviewResponse } from '../../types/patientOverview';
import {
  buildTelehealthRoomUrl,
  useDoctorPreferences,
  type DoctorSoapTemplate,
} from '../../utils/doctorPreferences';
import { readPersonalQuirks } from '../../utils/personalQuirks';
import {
  BiomarkerRangeBar,
  BotanicalWatermark,
  MiniSparkline,
  MonogramAvatar,
  HatchedProgressBar,
  AnimatedOverlay,
  PageTransitionContainer,
  TOGGLE_SPRING,
  useMotionReduced,
  useToast,
} from '../shared';

export interface TelehealthConsultationRoomProps {
  open?: boolean;
  patient: any;
  onClose: () => void;
  onSaveNote?: (note: string) => void;
  labReports?: any[];
  overviewData?: PatientOverviewResponse | null;
  alerts?: any[];
  medications?: string[] | any[];
  appointmentLink?: string | null;
  onNoteSaved?: () => void;
}

type HudTab = 'chart' | 'soap';

const getLocalTodayISO = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

const formatStageLabel = (stage?: string | null): string => {
  if (!stage) return 'Unspecified stage';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const formatElapsedTime = (totalSeconds: number): string => {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
};

const sanitizeClinicalCopy = (raw?: string | null): string => {
  if (!raw) return '';
  return raw
    .replace(/\(\s*\d{1,3}(?:\.\d+)?%\s*confidence\s*\)\s*:?\s*/gi, '')
    .replace(/\bDr\.\s+Dr\.\s+/gi, 'Dr. ')
    .replace(/\.{2,}/g, '.')
    .trim();
};

const normalizeMedsList = (meds: any): string[] => {
  if (Array.isArray(meds)) {
    return meds
      .map((m) => (typeof m === 'string' ? m : m?.name || m?.medication_name || ''))
      .map((s) => String(s).trim())
      .filter(Boolean);
  }
  if (typeof meds === 'string') {
    return meds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

interface RealAnalyteItem {
  key: string;
  name: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
  flag: 'high' | 'low' | 'normal';
  reportDate?: string;
}

const FALLBACK_REFERENCE_RANGES: Array<{
  aliases: string[];
  low: number;
  high: number;
  unit: string;
}> = [
  { aliases: ['fsh', 'follicle stimulating hormone', 'serum fsh'], low: 3.5, high: 12.5, unit: 'mIU/mL' },
  { aliases: ['estradiol', 'e2', 'serum estradiol', '17-beta estradiol'], low: 30, high: 120, unit: 'pg/mL' },
  { aliases: ['tsh', 'thyroid stimulating hormone', 'thyrotropin'], low: 0.4, high: 4.5, unit: 'mIU/L' },
  { aliases: ['free t4', 'ft4', 'free thyroxine'], low: 0.8, high: 1.8, unit: 'ng/dL' },
  { aliases: ['free t3', 'ft3', 'free triiodothyronine'], low: 2.3, high: 4.2, unit: 'pg/mL' },
  { aliases: ['hemoglobin', 'hb', 'haemoglobin'], low: 12.0, high: 15.5, unit: 'g/dL' },
  { aliases: ['ferritin', 'serum ferritin'], low: 15, high: 150, unit: 'ng/mL' },
  { aliases: ['lh', 'luteinizing hormone'], low: 2.0, high: 15.0, unit: 'mIU/mL' },
  { aliases: ['amh', 'anti-mullerian hormone'], low: 1.0, high: 4.0, unit: 'ng/mL' },
  { aliases: ['vitamin d', 'vitamin d3', '25-oh vitamin d', 'vit d'], low: 30, high: 100, unit: 'ng/mL' },
  { aliases: ['vitamin b12', 'vit b12', 'b12'], low: 200, high: 900, unit: 'pg/mL' },
  { aliases: ['hba1c', 'a1c', 'glycated hemoglobin'], low: 4.0, high: 5.6, unit: '%' },
  { aliases: ['fasting glucose', 'glucose', 'fbs'], low: 70, high: 99, unit: 'mg/dL' },
  { aliases: ['progesterone', 'serum progesterone'], low: 0.2, high: 15.0, unit: 'ng/mL' },
  { aliases: ['testosterone', 'total testosterone'], low: 15, high: 70, unit: 'ng/dL' },
  { aliases: ['total cholesterol', 'cholesterol'], low: 120, high: 200, unit: 'mg/dL' },
  { aliases: ['hdl', 'hdl cholesterol'], low: 50, high: 90, unit: 'mg/dL' },
  { aliases: ['ldl', 'ldl cholesterol'], low: 50, high: 100, unit: 'mg/dL' },
  { aliases: ['triglycerides', 'tg'], low: 50, high: 150, unit: 'mg/dL' },
  { aliases: ['calcium', 'serum calcium'], low: 8.5, high: 10.5, unit: 'mg/dL' },
];

const lookupFallbackRange = (rawName: string) => {
  const norm = rawName.toLowerCase().replace(/\([^)]*\)/g, '').trim();
  if (!norm) return null;
  for (const spec of FALLBACK_REFERENCE_RANGES) {
    if (spec.aliases.includes(norm)) return spec;
  }
  for (const spec of FALLBACK_REFERENCE_RANGES) {
    if (spec.aliases.some((alias) => alias.length >= 3 && norm.includes(alias))) return spec;
  }
  return null;
};

const TELEHEALTH_HUD_THEME_VARS: React.CSSProperties = {
  ['--text-primary' as string]: '#F2F6F4',
  ['--text-secondary' as string]: '#B5CBC4',
  ['--text-muted' as string]: '#8CA69E',
  ['--card-bg' as string]: '#11201D',
  ['--card-border' as string]: 'rgba(255, 255, 255, 0.12)',
  ['--surface-secondary' as string]: 'rgba(255, 255, 255, 0.11)',
  ['--primary' as string]: '#7AD4C2',
  ['--accent-soft' as string]: 'rgba(122, 212, 194, 0.16)',
  ['--blush-fill' as string]: 'rgba(212, 97, 83, 0.24)',
  ['--blush-text' as string]: '#F6B8AE',
  ['--status-error' as string]: '#F19A8D',
};

const extractVerifiedAnalytes = (reports: any[]): RealAnalyteItem[] => {
  if (!Array.isArray(reports) || reports.length === 0) return [];
  const verifiedReports = reports.filter(
    (r) =>
      r?.status === 'verified' ||
      (Array.isArray(r?.analytes) && r.analytes.some((a: any) => a?.is_verified_by_user))
  );
  if (verifiedReports.length === 0) return [];

  const sorted = [...verifiedReports].sort((a, b) =>
    String(b.report_date || b.created_at || '').localeCompare(
      String(a.report_date || a.created_at || '')
    )
  );

  const seen = new Map<string, RealAnalyteItem>();
  for (const rep of sorted) {
    const isRepVerified = rep?.status === 'verified';
    const analytes = Array.isArray(rep.analytes) ? rep.analytes : [];
    for (const a of analytes) {
      if (!isRepVerified && !a?.is_verified_by_user) continue;
      const name = String(a.analyte_name || a.name || '').trim();
      if (!name) continue;
      const dedupeKey = name.toLowerCase();
      if (seen.has(dedupeKey)) continue;

      const numericValue = Number(a.numeric_value ?? a.value);
      if (!Number.isFinite(numericValue)) continue;

      const fallback = lookupFallbackRange(name);
      const backendLow =
        a.reference_range_low != null && Number.isFinite(Number(a.reference_range_low))
          ? Number(a.reference_range_low)
          : null;
      const backendHigh =
        a.reference_range_high != null && Number.isFinite(Number(a.reference_range_high))
          ? Number(a.reference_range_high)
          : null;
      const hasBackendRange =
        backendLow !== null && backendHigh !== null && backendHigh > backendLow;

      const low = hasBackendRange ? backendLow : fallback ? fallback.low : backendLow;
      const high = hasBackendRange ? backendHigh : fallback ? fallback.high : backendHigh;
      const hasRange = low !== null && high !== null && high > low;

      const rawFlag = String(a.flag || '').toLowerCase();
      let flag: 'high' | 'low' | 'normal' = 'normal';
      if (rawFlag === 'high' || rawFlag === 'elevated' || rawFlag === 'critical') {
        flag = 'high';
      } else if (rawFlag === 'low') {
        flag = 'low';
      } else if (hasRange) {
        if (numericValue > high!) flag = 'high';
        else if (numericValue < low!) flag = 'low';
      }

      seen.set(dedupeKey, {
        key: a.id || `${dedupeKey}-${seen.size}`,
        name,
        value: numericValue,
        unit: a.unit ? String(a.unit) : fallback?.unit || '',
        low,
        high,
        flag,
        reportDate: rep.report_date,
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) => {
    const aAbn = a.flag !== 'normal' ? 1 : 0;
    const bAbn = b.flag !== 'normal' ? 1 : 0;
    return bAbn - aAbn;
  });
};

export const TelehealthConsultationRoom: React.FC<TelehealthConsultationRoomProps> = ({
  open = true,
  patient,
  onClose,
  onSaveNote,
  labReports: labReportsProp,
  overviewData: overviewDataProp,
  alerts: alertsProp,
  medications: medicationsProp,
  appointmentLink,
  onNoteSaved,
}) => {
  const toast = useToast();
  const reducedMotion = useMotionReduced();
  const [prefs] = useDoctorPreferences();
  const patientId: string = patient?.patient_id || patient?.id || '';
  const patientName: string = patient?.full_name || 'Patient';
  const roomUrl = useMemo(
    () =>
      buildTelehealthRoomUrl(
        patientId,
        appointmentLink || patient?.meeting_link || null,
        prefs.telehealthUrlTemplate
      ),
    [patientId, appointmentLink, patient?.meeting_link, prefs.telehealthUrlTemplate]
  );

  // Live ticking timer
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Local media controls (opt-in camera)
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isBlurOn, setIsBlurOn] = useState(false);
  const [isRequestingCamera, setIsRequestingCamera] = useState(false);
  const [streamVersion, setStreamVersion] = useState(0);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  // Right Clinical HUD tabs & fetched fallback state
  const [activeHudTab, setActiveHudTab] = useState<HudTab>('chart');
  const [fetchedLabs, setFetchedLabs] = useState<any[] | null>(null);
  const [fetchedOverview, setFetchedOverview] = useState<PatientOverviewResponse | null>(null);
  const [isLoadingHud, setIsLoadingHud] = useState(false);

  // Structured SOAP note state (auto-saved per patient in sessionStorage)
  const soapDraftKey = patientId ? `menocare_soap_draft_${patientId}` : '';
  const [subjective, setSubjective] = useState('');
  const [assessment, setAssessment] = useState('');
  const [plan, setPlan] = useState('');
  const [isSavingSoap, setIsSavingSoap] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Restore SOAP draft when room opens for a patient
  useEffect(() => {
    if (!open || !soapDraftKey) return;
    try {
      const raw = sessionStorage.getItem(soapDraftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.subjective === 'string') setSubjective(parsed.subjective);
        if (typeof parsed.assessment === 'string') setAssessment(parsed.assessment);
        if (typeof parsed.plan === 'string') setPlan(parsed.plan);
      }
    } catch {
      // Ignore storage errors
    }
  }, [open, soapDraftKey]);

  // Auto-save SOAP draft locally as clinician types
  useEffect(() => {
    if (!open || !soapDraftKey) return;
    try {
      if (!subjective && !assessment && !plan) {
        sessionStorage.removeItem(soapDraftKey);
      } else {
        sessionStorage.setItem(soapDraftKey, JSON.stringify({ subjective, assessment, plan }));
      }
    } catch {
      // Ignore storage errors
    }
  }, [open, soapDraftKey, subjective, assessment, plan]);

  const stopAllMediaTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop errors
        }
      });
      mediaStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  }, []);

  const handleCloseSession = useCallback(() => {
    stopAllMediaTracks();
    onClose();
  }, [onClose, stopAllMediaTracks]);

  // Body scroll lock, Escape handler, and guaranteed media cleanup on unmount
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleCloseSession();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      stopAllMediaTracks();
    };
  }, [open, handleCloseSession, stopAllMediaTracks]);

  // Live ticking session timer (1s cadence)
  useEffect(() => {
    if (!open) {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  // Attach active MediaStream to <video> whenever stream or camera visibility updates
  useEffect(() => {
    const videoEl = localVideoRef.current;
    if (!videoEl) return;
    if (isCameraOn && mediaStreamRef.current) {
      videoEl.srcObject = mediaStreamRef.current;
      videoEl.play().catch(() => {
        // autoplay may require gesture; muted inline generally succeeds
      });
    } else {
      videoEl.srcObject = null;
    }
  }, [isCameraOn, streamVersion]);

  // Lazily fetch real labs & 30d overview if not passed via props
  useEffect(() => {
    if (!patientId) return;
    const needLabs = labReportsProp === undefined;
    const needOverview = overviewDataProp === undefined;
    if (!needLabs && !needOverview) return;

    let cancelled = false;
    setIsLoadingHud(true);

    const tasks: Promise<void>[] = [];
    if (needLabs) {
      tasks.push(
        api
          .listLabReports(patientId)
          .then((res) => {
            if (!cancelled) setFetchedLabs(Array.isArray(res) ? res : []);
          })
          .catch(() => {
            if (!cancelled) setFetchedLabs([]);
          })
      );
    }
    if (needOverview) {
      tasks.push(
        api
          .getPatientOverview(30, { patientId, clientDate: getLocalTodayISO() })
          .then((res) => {
            if (!cancelled) setFetchedOverview(res);
          })
          .catch(() => {
            if (!cancelled) setFetchedOverview(null);
          })
      );
    }

    Promise.all(tasks).finally(() => {
      if (!cancelled) setIsLoadingHud(false);
    });

    return () => {
      cancelled = true;
    };
  }, [patientId, labReportsProp, overviewDataProp]);

  const resolvedLabReports = labReportsProp !== undefined ? labReportsProp : fetchedLabs ?? [];
  const resolvedOverview = overviewDataProp !== undefined ? overviewDataProp : fetchedOverview;
  const resolvedAlerts = useMemo(() => {
    const list = alertsProp !== undefined ? alertsProp : patient?.alerts || [];
    return Array.isArray(list)
      ? list.filter((a: any) => !a?.is_acknowledged_by_doctor)
      : [];
  }, [alertsProp, patient]);

  const resolvedMedications = useMemo(() => {
    if (medicationsProp !== undefined) return normalizeMedsList(medicationsProp);
    return normalizeMedsList(patient?.current_medications);
  }, [medicationsProp, patient]);

  const verifiedAnalytes = useMemo(
    () => extractVerifiedAnalytes(resolvedLabReports),
    [resolvedLabReports]
  );

  const pendingLabReportsCount = useMemo(
    () => resolvedLabReports.filter((r: any) => r?.status && r.status !== 'verified').length,
    [resolvedLabReports]
  );

  const sparkValues = useMemo(() => {
    if (!resolvedOverview?.burden_series?.length) return [];
    const todayISO = getLocalTodayISO();
    return resolvedOverview.burden_series
      .filter((pt) => pt.date && pt.date <= todayISO && pt.burden !== null && pt.burden !== undefined)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((pt) => Number(pt.burden))
      .filter((v) => Number.isFinite(v));
  }, [resolvedOverview]);

  const burdenScore = resolvedOverview?.overall_summary?.avg_daily_burden ?? null;
  const burdenTier = resolvedOverview?.overall_summary?.burden_tier ?? null;
  const adherencePct = resolvedOverview?.period?.adherence_pct ?? null;
  const loggedDays = resolvedOverview?.period?.logged_days ?? 0;

  const handleToggleCamera = async () => {
    if (isCameraOn) {
      stopAllMediaTracks();
      setIsCameraOn(false);
      setStreamVersion((v) => v + 1);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.warning(
        'Camera preview unavailable',
        'Your browser does not support camera access in this context.'
      );
      return;
    }

    setIsRequestingCamera(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 360 } },
          audio: true,
        });
      } catch {
        // Fallback to video-only if microphone permission or device fails
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 360 } },
          audio: false,
        });
      }

      stream.getAudioTracks().forEach((track) => {
        track.enabled = !isMuted;
      });
      mediaStreamRef.current = stream;
      setIsCameraOn(true);
      setStreamVersion((v) => v + 1);
    } catch (err: any) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      toast.warning(
        denied ? 'Camera permission denied' : 'Unable to start camera preview',
        denied
          ? 'Allow camera access in your browser settings or join directly in the Jitsi room.'
          : 'No active camera was detected. You can still launch the Jitsi room.'
      );
    } finally {
      setIsRequestingCamera(false);
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
  };

  const isJitsiUrl = roomUrl.toLowerCase().includes('jit.si');
  const openRoomLabel = isJitsiUrl ? 'Open Jitsi Room' : 'Open Video Room';

  const handleOpenJitsi = () => {
    window.open(roomUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(roomUrl);
      toast.success('Patient invite link copied', roomUrl);
    } catch {
      toast.error('Could not copy invite link', 'Clipboard access was blocked by your browser.');
    }
  };

  const handleApplySoapTemplate = (tpl: DoctorSoapTemplate) => {
    setSubjective((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.subjective}` : tpl.subjective));
    setAssessment((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.assessment}` : tpl.assessment));
    setPlan((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.plan}` : tpl.plan));
    toast.success(`Inserted "${tpl.label}" template`);
  };

  const buildFormattedSoapText = () => {
    const parts: string[] = [];
    if (subjective.trim()) parts.push(`S: ${subjective.trim()}`);
    if (assessment.trim()) parts.push(`A: ${assessment.trim()}`);
    if (plan.trim()) parts.push(`P: ${plan.trim()}`);
    const signOff = readPersonalQuirks().soapSignOff.trim();
    if (parts.length > 0 && signOff) {
      parts.push(`— ${signOff}`);
    }
    return parts.join('\n\n');
  };

  const handleCopySoap = async () => {
    const formatted = buildFormattedSoapText();
    if (!formatted) {
      toast.warning('No SOAP content to copy', 'Enter Subjective, Assessment, or Plan notes first.');
      return;
    }
    try {
      await navigator.clipboard.writeText(formatted);
      toast.success('SOAP note copied to clipboard');
    } catch {
      toast.error('Could not copy note', 'Clipboard access was blocked by your browser.');
    }
  };

  const handleSaveSoapRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = subjective.trim();
    const a = assessment.trim();
    const p = plan.trim();

    if (!s && !a && !p) {
      toast.warning('SOAP note is empty', 'Add Subjective, Assessment, or Plan details before saving.');
      return;
    }

    if (!patientId) {
      toast.error('Missing patient record', 'Cannot persist SOAP note without a linked patient ID.');
      return;
    }

    setIsSavingSoap(true);
    try {
      await api.createPatientNote(patientId, {
        note_type: 'telehealth_soap',
        subjective: s,
        objective: '',
        assessment: a,
        plan: p,
      });
      onSaveNote?.(buildFormattedSoapText());
      onNoteSaved?.();
      const now = new Date();
      setLastSavedAt(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      );
      setSubjective('');
      setAssessment('');
      setPlan('');
      if (soapDraftKey) {
        try {
          sessionStorage.removeItem(soapDraftKey);
        } catch {
          // ignore
        }
      }
      toast.success('SOAP note saved to patient record');
    } catch (err: any) {
      toast.error('Could not save SOAP note', err?.message || 'Please try again.');
    } finally {
      setIsSavingSoap(false);
    }
  };

  return (
    <AnimatedOverlay
      open={open}
      onClose={handleCloseSession}
      variant="fullscreen"
      zIndexClassName="z-[60]"
      backdropClassName="bg-[#0B1513]/85 backdrop-blur-sm"
      panelClassName="w-full h-full bg-[#0B1513] text-[#F2F6F4] flex flex-col p-3 sm:p-5 gap-3.5 overflow-hidden font-sans"
      ariaLabel={`Clinical telehealth studio with ${patientName}`}
      closeOnBackdrop={false}
    >
      {/* Top Frosted Botanical Studio Bar (Single live ticking timer; End Visit lives in bottom control dock) */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 rounded-full bg-white/[0.06] border border-white/10 backdrop-blur-xl shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#7AD4C2] opacity-70" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#7AD4C2]" />
          </span>
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#F4F7F5] truncate">
              {patientName}
            </span>
            <span className="hidden sm:inline text-white/25" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline text-[12px] text-[#9BB4AC] truncate">
              {formatStageLabel(patient?.straw_stage)}
              {patient?.age != null ? ` · ${patient.age} yrs` : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-[11px] font-medium text-[#9BB4AC]">
            Live Session
          </span>
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] border border-white/10 font-mono text-[11.5px] font-medium text-[#7AD4C2] tabular-nums shrink-0"
            aria-label={`Session duration ${formatElapsedTime(elapsedSeconds)}`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#7AD4C2]" aria-hidden="true" />
            <span>{formatElapsedTime(elapsedSeconds)}</span>
          </span>
        </div>
      </header>

      {/* Studio Main Split: Warm Deep Botanical Video Stage + Live 400px Real-Data HUD */}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0 overflow-hidden">
        {/* LEFT: Warm Deep Botanical Video Stage */}
        <section
          aria-label="Telehealth video stage"
          className="flex-1 min-w-0 min-h-[290px] rounded-[24px] border border-white/10 relative flex flex-col items-center justify-center p-6 overflow-hidden"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, #132722 0%, #0E1A17 55%, #0B1513 100%)',
          }}
        >
          {/* Ambient Botanical Watermark Texture */}
          <BotanicalWatermark className="absolute -right-10 -bottom-12 w-[360px] h-[290px] text-[#7AD4C2] opacity-[0.14]" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full opacity-20 blur-3xl"
            style={{ background: 'radial-gradient(circle, #3A8D7B 0%, transparent 70%)' }}
          />

          {/* Floating Local Camera PiP Tile */}
          <div className="absolute top-4 right-4 z-10 w-40 sm:w-52 aspect-video rounded-2xl overflow-hidden bg-[#0E1E1A]/90 border border-white/15 backdrop-blur-md shadow-2xl flex flex-col items-center justify-center">
            {isCameraOn ? (
              <>
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover transition-[filter,transform] duration-300 -scale-x-100 ${
                    isBlurOn ? 'blur-[8px] scale-110' : ''
                  }`}
                />
                <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                  <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-medium text-[#F2F6F4]">
                    You{isBlurOn ? ' · Blur' : ''}
                  </span>
                  {isMuted && (
                    <span className="p-1 rounded-full bg-[#D46153]/90 text-white" aria-label="Muted">
                      <MicOff className="w-2.5 h-2.5" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="p-3 text-center space-y-1.5">
                <div className="w-8 h-8 rounded-full bg-white/[0.08] text-[#9BB4AC] flex items-center justify-center mx-auto">
                  <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <div className="text-[11px] font-medium text-[#C5D5CF]">Camera Preview Off</div>
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  disabled={isRequestingCamera}
                  className="text-[10.5px] font-semibold text-[#7AD4C2] hover:underline disabled:opacity-60 cursor-pointer"
                >
                  {isRequestingCamera ? 'Connecting…' : 'Enable preview'}
                </button>
              </div>
            )}
          </div>

          {/* Centerpiece Patient Presence with Concentric Audio-Pulse Rings */}
          <div className="relative z-10 flex flex-col items-center text-center max-w-md space-y-5 pb-14">
            <div className="relative flex items-center justify-center">
              <span
                aria-hidden="true"
                className="absolute w-36 h-36 rounded-full border border-[#7AD4C2]/30 bg-[#7AD4C2]/[0.06] mc-audio-pulse"
              />
              <span
                aria-hidden="true"
                className="absolute w-48 h-48 rounded-full border border-[#7AD4C2]/15 mc-audio-pulse"
                style={{ animationDelay: '0.9s' }}
              />
              <div className="relative p-1.5 rounded-full bg-white/[0.07] border border-white/15 shadow-2xl">
                <MonogramAvatar
                  name={patientName}
                  size="lg"
                  active
                  className="!w-24 !h-24 !text-[26px]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="font-serif text-[26px] sm:text-[30px] font-normal text-[#F4F7F5] tracking-[-0.02em] leading-tight">
                {patientName}
              </h2>
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.08] border border-white/10 text-[12px] font-medium text-[#C7DDD6]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7AD4C2] animate-pulse" aria-hidden="true" />
                <span>Room Ready · Waiting for patient to join</span>
              </div>
            </div>

            {/* 1-Click Jitsi Room + Copy Invite Link */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleOpenJitsi}
                className="h-10 px-5 rounded-full bg-[#247A68] hover:bg-[#1E6858] text-white text-[12.5px] font-semibold inline-flex items-center gap-2 shadow-lg transition-colors mc-press cursor-pointer"
              >
                <span>{openRoomLabel}</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="h-10 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[#E8F1EE] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors mc-press cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-[#7AD4C2]" aria-hidden="true" />
                <span>Copy Patient Invite Link</span>
              </button>
            </div>
          </div>

          {/* Floating Frosted-Glass Call Control Dock */}
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 backdrop-blur-xl bg-white/10 border border-white/15 rounded-full px-3 py-2 flex items-center gap-1.5 sm:gap-2 shadow-2xl">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-pressed={isMuted}
              title={isMuted ? 'Unmute mic' : 'Mute mic'}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isMuted
                  ? 'bg-[#D46153] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-[#F2F6F4]'
              }`}
            >
              {isMuted ? (
                <MicOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Mic className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleCamera}
              disabled={isRequestingCamera}
              aria-label={isCameraOn ? 'Turn camera preview off' : 'Turn camera preview on'}
              aria-pressed={isCameraOn}
              title={isCameraOn ? 'Stop camera preview' : 'Start camera preview'}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer ${
                isCameraOn
                  ? 'bg-[#247A68] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-[#F2F6F4]'
              }`}
            >
              {isCameraOn ? (
                <Video className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VideoOff className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsBlurOn((v) => !v)}
              aria-label={isBlurOn ? 'Disable privacy blur' : 'Enable privacy blur'}
              aria-pressed={isBlurOn}
              title={isBlurOn ? 'Privacy blur on' : 'Privacy blur off'}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isBlurOn
                  ? 'bg-[#7AD4C2]/25 text-[#7AD4C2] ring-1 ring-[#7AD4C2]/50'
                  : 'bg-white/10 hover:bg-white/20 text-[#F2F6F4]'
              }`}
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleCopyInviteLink}
              aria-label="Copy patient invite link"
              title="Copy invite link"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-[#F2F6F4] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Link2 className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleOpenJitsi}
              aria-label={`${openRoomLabel} in new tab`}
              title={openRoomLabel}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-[#F2F6F4] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="w-px h-6 bg-white/15 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={handleCloseSession}
              className="h-10 px-4 rounded-full bg-[#D46153] hover:bg-[#C15143] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">End Visit</span>
            </button>
          </div>
        </section>

        {/* RIGHT: Live Real-Data Clinical HUD (400px Panel, 2 Clean Tabs) */}
        <aside
          aria-label="Live clinical chart and SOAP note panel"
          style={TELEHEALTH_HUD_THEME_VARS}
          className="w-full lg:w-[400px] shrink-0 rounded-[24px] bg-[#11201D] border border-white/10 flex flex-col overflow-hidden min-h-0"
        >
          {/* 2-Tab Pill Switcher */}
          <div className="p-3.5 border-b border-white/10 shrink-0">
            <div
              role="tablist"
              aria-label="Telehealth clinical tools"
              className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white/[0.06] border border-white/10"
            >
              {(
                [
                  { id: 'chart', label: 'Patient Chart', icon: ClipboardList },
                  { id: 'soap', label: 'SOAP Note', icon: FileText },
                ] as const
              ).map((tab) => {
                const active = activeHudTab === tab.id;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveHudTab(tab.id)}
                    className={`relative h-8 rounded-full text-[12.5px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'text-white font-semibold'
                        : 'text-[#A6BCB5] hover:text-[#F2F6F4] font-medium'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="telehealth-hud-tab-pill"
                        transition={reducedMotion ? { duration: 0.01 } : TOGGLE_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-[#247A68] shadow-sm"
                      />
                    )}
                    <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <PageTransitionContainer pageKey={activeHudTab} className="flex-1 min-h-0 flex flex-col">
          {/* TAB 1: REAL-DATA PATIENT CHART */}
          {activeHudTab === 'chart' ? (
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
              {/* Patient Clinical Context */}
              <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                  <span className="text-[10.5px] text-[#8CA69E] block">STRAW+10 Stage</span>
                  <span className="font-semibold text-[#7AD4C2] block mt-0.5 truncate">
                    {formatStageLabel(patient?.straw_stage)}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                  <span className="text-[10.5px] text-[#8CA69E] block">Age / MRN</span>
                  <span className="font-semibold text-[#F2F6F4] tabular-nums block mt-0.5 truncate">
                    {patient?.age != null ? `${patient.age} yrs` : 'Age —'}
                    {patientId ? ` · #${patientId.slice(0, 6).toUpperCase()}` : ''}
                  </span>
                </div>
              </div>

              {/* 30-Day Symptom Burden + MiniSparkline */}
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#D6E6E0]">
                    <Activity className="w-3.5 h-3.5 text-[#7AD4C2]" aria-hidden="true" />
                    <span>30-Day Symptom Burden</span>
                  </span>
                  {burdenTier && (
                    <span className="text-[10.5px] font-medium text-[#7AD4C2] capitalize">
                      {burdenTier}
                    </span>
                  )}
                </div>

                {isLoadingHud && resolvedOverview === null ? (
                  <div className="h-12 rounded-xl bg-white/[0.05] animate-pulse" />
                ) : (
                  <>
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <span className="text-[22px] font-semibold text-[#F4F7F5] tabular-nums leading-none">
                          {burdenScore != null ? burdenScore.toFixed(1) : '—'}
                        </span>
                        {burdenScore != null && (
                          <span className="text-[11.5px] text-[#8CA69E] ml-1">/24</span>
                        )}
                        <span className="text-[11px] text-[#8CA69E] block mt-1 tabular-nums">
                          {adherencePct != null
                            ? `${adherencePct}% adherence (${loggedDays}/30d)`
                            : 'No 30d check-ins yet'}
                        </span>
                      </div>
                      <MiniSparkline
                        values={sparkValues}
                        width={108}
                        height={30}
                        stroke="#7AD4C2"
                      />
                    </div>
                    {adherencePct != null && (
                      <HatchedProgressBar
                        valuePct={adherencePct}
                        heightClassName="h-1.5"
                        className="!bg-white/10"
                        ariaLabel="30-day logging adherence"
                      />
                    )}
                  </>
                )}
              </div>

              {/* Real Verified Biomarkers */}
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#D6E6E0]">
                    <FlaskConical className="w-3.5 h-3.5 text-[#7AD4C2]" aria-hidden="true" />
                    <span>Verified Lab Analytes</span>
                  </span>
                  {verifiedAnalytes.length > 0 && (
                    <span className="text-[10.5px] text-[#8CA69E] tabular-nums">
                      {verifiedAnalytes.length} on file
                    </span>
                  )}
                </div>

                {isLoadingHud && resolvedLabReports.length === 0 ? (
                  <div className="h-14 rounded-xl bg-white/[0.05] animate-pulse" />
                ) : verifiedAnalytes.length === 0 ? (
                  <div className="py-1 space-y-1">
                    <p className="text-[12px] text-[#8CA69E]">
                      No verified labs uploaded yet
                    </p>
                    {pendingLabReportsCount > 0 && (
                      <p className="text-[11px] text-[#78928A]">
                        {pendingLabReportsCount} uploaded{' '}
                        {pendingLabReportsCount === 1 ? 'report' : 'reports'} awaiting verification
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.08]">
                    {verifiedAnalytes.slice(0, 6).map((bio) => (
                      <BiomarkerRangeBar
                        key={bio.key}
                        variant="inline"
                        unitSystem={prefs.labUnitSystem}
                        name={bio.name}
                        value={bio.value}
                        unit={bio.unit}
                        low={bio.low}
                        high={bio.high}
                        flag={bio.flag}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Active Priority Flags */}
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#D6E6E0]">
                    <AlertCircle className="w-3.5 h-3.5 text-[#F19A8D]" aria-hidden="true" />
                    <span>Active Priority Flags</span>
                  </span>
                  <span className="text-[10.5px] text-[#8CA69E] tabular-nums">
                    {resolvedAlerts.length} active
                  </span>
                </div>

                {resolvedAlerts.length === 0 ? (
                  <p className="text-[12px] text-[#8CA69E] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#7AD4C2] shrink-0" aria-hidden="true" />
                    <span>No active priority flags.</span>
                  </p>
                ) : (
                  <ul className="divide-y divide-white/[0.08]">
                    {resolvedAlerts.slice(0, 5).map((al: any, idx: number) => {
                      const sev = String(al.severity_level || 'review').toLowerCase();
                      const isHigh = sev === 'emergency' || sev === 'urgent' || sev === 'high';
                      const desc = sanitizeClinicalCopy(al.evidence_summary || al.description);
                      return (
                        <li key={al.id || idx} className="py-2 first:pt-0.5 last:pb-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-medium text-[#F2F6F4] truncate">
                              {al.condition_name}
                            </span>
                            <span
                              className={`text-[10px] font-semibold uppercase shrink-0 ${
                                isHigh ? 'text-[#F4ABA0]' : 'text-[#E8C87A]'
                              }`}
                            >
                              {sev}
                            </span>
                          </div>
                          {desc && (
                            <p className="text-[11px] text-[#9BB4AC] leading-snug line-clamp-2">
                              {desc}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Active Medications */}
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#D6E6E0]">
                  <Pill className="w-3.5 h-3.5 text-[#7AD4C2]" aria-hidden="true" />
                  <span>Active Medications</span>
                </span>
                {resolvedMedications.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {resolvedMedications.map((med, idx) => (
                      <span
                        key={`${med}-${idx}`}
                        className="px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 text-[11.5px] text-[#E6F0EC]"
                      >
                        {med}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] text-[#8CA69E]">No active medications recorded.</p>
                )}
              </div>
            </div>
          ) : (
            /* TAB 2: STRUCTURED IN-CALL SOAP NOTE COMPOSER */
            <form
              onSubmit={handleSaveSoapRecord}
              className="flex-1 flex flex-col overflow-y-auto overscroll-contain p-4 gap-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#D6E6E0]">
                  Telehealth SOAP Documentation
                </span>
                {lastSavedAt && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#7AD4C2] tabular-nums">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    <span>Saved {lastSavedAt}</span>
                  </span>
                )}
              </div>

              {/* Hick's Law Quick-Phrase Chips (Recognition over Recall) */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'VMS improving', field: 's', text: 'Vasomotor symptoms improving since last check-in.' },
                  { label: 'Sleep persists', field: 's', text: 'Sleep disruption persists; discussed sleep hygiene.' },
                  { label: 'HRT discussed', field: 'a', text: 'Reviewed HRT risks, benefits, and symptom trajectory.' },
                  { label: 'Follow-up labs', field: 'p', text: 'Ordered follow-up hormone & metabolic panel.' },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      if (chip.field === 's') {
                        setSubjective((prev) => (prev ? `${prev}\n${chip.text}` : chip.text));
                      } else if (chip.field === 'a') {
                        setAssessment((prev) => (prev ? `${prev}\n${chip.text}` : chip.text));
                      } else {
                        setPlan((prev) => (prev ? `${prev}\n${chip.text}` : chip.text));
                      }
                    }}
                    className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-[#CFE2DB] transition-colors cursor-pointer"
                  >
                    + {chip.label}
                  </button>
                ))}
              </div>

              {prefs.soapTemplates.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8CA69E] block">
                    Quick-Insert Snippets
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {prefs.soapTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplySoapTemplate(tpl)}
                        className="px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-[11px] font-medium text-[#D6E6E0] transition-colors cursor-pointer"
                      >
                        + {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="telehealth-soap-s"
                  className="text-[11px] font-semibold text-[#A6BCB5] block"
                >
                  Subjective (S)
                </label>
                <textarea
                  id="telehealth-soap-s"
                  rows={3}
                  value={subjective}
                  onChange={(e) => setSubjective(e.target.value)}
                  placeholder="Patient-reported vasomotor symptoms, sleep quality, mood changes…"
                  className="w-full p-3 rounded-2xl bg-white/[0.05] border border-white/10 focus:border-[#7AD4C2]/60 text-[12.5px] text-[#F4F7F5] placeholder:text-[#78928A] focus:outline-none focus:ring-2 focus:ring-[#7AD4C2]/25 resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="telehealth-soap-a"
                  className="text-[11px] font-semibold text-[#A6BCB5] block"
                >
                  Assessment (A)
                </label>
                <textarea
                  id="telehealth-soap-a"
                  rows={3}
                  value={assessment}
                  onChange={(e) => setAssessment(e.target.value)}
                  placeholder="Clinical impression, STRAW+10 transition synthesis, lab correlation…"
                  className="w-full p-3 rounded-2xl bg-white/[0.05] border border-white/10 focus:border-[#7AD4C2]/60 text-[12.5px] text-[#F4F7F5] placeholder:text-[#78928A] focus:outline-none focus:ring-2 focus:ring-[#7AD4C2]/25 resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="telehealth-soap-p"
                  className="text-[11px] font-semibold text-[#A6BCB5] block"
                >
                  Plan (P)
                </label>
                <textarea
                  id="telehealth-soap-p"
                  rows={3}
                  value={plan}
                  onChange={(e) => setPlan(e.target.value)}
                  placeholder="Medication titrations, HRT protocol adjustments, follow-up interval…"
                  className="w-full p-3 rounded-2xl bg-white/[0.05] border border-white/10 focus:border-[#7AD4C2]/60 text-[12.5px] text-[#F4F7F5] placeholder:text-[#78928A] focus:outline-none focus:ring-2 focus:ring-[#7AD4C2]/25 resize-none"
                />
              </div>

              <div className="mt-auto pt-3 border-t border-white/10 space-y-2">
                <button
                  type="submit"
                  disabled={isSavingSoap}
                  className="w-full h-10 px-4 rounded-full bg-[#247A68] hover:bg-[#1E6858] disabled:opacity-50 text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors mc-press cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSavingSoap ? 'Saving to Patient Record…' : 'Save to Patient SOAP Record'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySoap}
                  className="w-full h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#C5D5CF] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Formatted Note</span>
                </button>
              </div>
            </form>
          )}
          </PageTransitionContainer>

          {/* Quiet Footer Hint */}
          <div className="px-4 py-2.5 border-t border-white/10 text-center text-[10.5px] text-[#7D978F] shrink-0">
            Press Esc to exit · All clinical data synced live from patient chart
          </div>
        </aside>
      </div>
    </AnimatedOverlay>
  );
};
