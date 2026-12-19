import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FlaskConical,
  FileText,
  ChevronDown,
  ChevronUp,
  Info,
  Upload,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  AnimatedNumber,
  HatchedProgressBar,
  BiomarkerRangeBar,
  BotanicalWatermark,
  SegmentedControl,
  StatusPill,
  EmptyState,
  Skeleton,
} from '../shared';

interface BiomarkerGaugesCardProps {
  labData?: any[];
  onUploadLab?: () => void;
  /** Bump to re-fetch the lab vault (e.g. right after a lab is verified or uploaded). */
  refreshKey?: number;
}

type BiomarkerCategory = 'hormones' | 'thyroid_iron' | 'metabolic';
type FilterTab = 'all' | 'hormones' | 'thyroid_iron' | 'out_of_range';

interface BiomarkerClinicalGuide {
  canonical: string;
  displayLabel: string;
  aliases: string[];
  category: BiomarkerCategory;
  categoryLabel: string;
  low: number;
  high: number;
  unit: string;
  plainSummary: string;
  highContext: string;
  lowContext: string;
  optimalContext: string;
}

const BIOMARKER_GUIDES: BiomarkerClinicalGuide[] = [
  {
    canonical: 'FSH',
    displayLabel: 'FSH (Follicle-Stimulating Hormone)',
    aliases: ['fsh', 'follicle stimulating hormone', 's.fsh', 'serum fsh'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 3.5,
    high: 12.5,
    unit: 'mIU/mL',
    plainSummary:
      'FSH is the signal your brain sends to your ovaries. As ovarian reserve changes during perimenopause and menopause, FSH naturally rises.',
    highContext:
      'Higher FSH values (especially above 25 mIU/mL) are commonly seen during the late menopause transition and postmenopause. Your doctor evaluates this alongside your cycle pattern and symptoms.',
    lowContext:
      'Lower FSH levels are typically seen earlier in the menstrual cycle or when taking hormonal therapy. Your clinician can help interpret timing.',
    optimalContext:
      'Within the typical premenopausal follicular reference range. Because FSH fluctuates day to day during perimenopause, a single normal value does not rule out transition symptoms.',
  },
  {
    canonical: 'Estradiol',
    displayLabel: 'Estradiol (E2)',
    aliases: ['estradiol', 'e2', 's.estradiol', '17-beta estradiol', 'serum estradiol'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 30,
    high: 120,
    unit: 'pg/mL',
    plainSummary:
      'Estradiol is the primary form of estrogen produced by the ovaries, supporting temperature regulation, sleep quality, bone strength, and vaginal comfort.',
    highContext:
      'Elevated estradiol can occur during mid-cycle surges, early perimenopause fluctuations, or estrogen therapy. Share your cycle day with your clinician.',
    lowContext:
      'Lower estradiol (often below 30 pg/mL) is common in late perimenopause and postmenopause and can contribute to hot flashes, night sweats, and dryness.',
    optimalContext:
      'Within the typical baseline reference range. Estrogen can swing widely across a single cycle during perimenopause.',
  },
  {
    canonical: 'TSH',
    displayLabel: 'TSH (Thyroid-Stimulating Hormone)',
    aliases: ['tsh', 'thyroid stimulating hormone', 's.tsh', 'thyrotropin', 'ultrasensitive tsh'],
    category: 'thyroid_iron',
    categoryLabel: 'Thyroid',
    low: 0.4,
    high: 4.5,
    unit: 'mIU/L',
    plainSummary:
      'TSH regulates your thyroid gland, which controls metabolism, body temperature, energy, and mood. Doctors routinely check it because thyroid shifts closely mimic menopause symptoms.',
    highContext:
      'An elevated TSH can point to an underactive thyroid (hypothyroidism), which may cause fatigue, brain fog, chilliness, or heavier periods. Worth reviewing with your doctor.',
    lowContext:
      'A low TSH can indicate an overactive thyroid (hyperthyroidism), which can mimic hot flashes, palpitations, anxiety, and restless sleep.',
    optimalContext:
      'Your thyroid-stimulating signal sits comfortably within the standard reference range, helping rule out thyroid mimics.',
  },
  {
    canonical: 'Free T4',
    displayLabel: 'Free T4 (Thyroxine)',
    aliases: ['free t4', 'ft4', 'free thyroxine'],
    category: 'thyroid_iron',
    categoryLabel: 'Thyroid',
    low: 0.8,
    high: 1.8,
    unit: 'ng/dL',
    plainSummary:
      'Free T4 measures the active thyroid hormone circulating in your bloodstream and is read alongside TSH to give a complete view of thyroid balance.',
    highContext:
      'Elevated Free T4 suggests excess thyroid hormone activity, which can drive heat intolerance, racing heart, and poor sleep.',
    lowContext:
      'Low Free T4 alongside elevated TSH supports an underactive thyroid pattern that can contribute to deep fatigue and sluggishness.',
    optimalContext:
      'Active circulating thyroid hormone is balanced within the standard adult reference interval.',
  },
  {
    canonical: 'Free T3',
    displayLabel: 'Free T3 (Triiodothyronine)',
    aliases: ['free t3', 'ft3', 'free triiodothyronine'],
    category: 'thyroid_iron',
    categoryLabel: 'Thyroid',
    low: 2.3,
    high: 4.2,
    unit: 'pg/mL',
    plainSummary:
      'Free T3 is the most metabolically active thyroid hormone, influencing cellular energy, warmth, and focus.',
    highContext:
      'Higher Free T3 may reflect increased thyroid output and can accompany palpitations or warmth.',
    lowContext:
      'Lower Free T3 can occur with hypothyroidism or physical stress and may contribute to low energy.',
    optimalContext: 'Free T3 is within the expected healthy reference interval.',
  },
  {
    canonical: 'Hemoglobin',
    displayLabel: 'Hemoglobin',
    aliases: ['hemoglobin', 'hb', 'haemoglobin', 'total hb'],
    category: 'thyroid_iron',
    categoryLabel: 'Iron & Blood',
    low: 12.0,
    high: 15.5,
    unit: 'g/dL',
    plainSummary:
      'Hemoglobin carries oxygen in your red blood cells. During perimenopause, heavy or prolonged cycles can gradually lower hemoglobin and cause fatigue.',
    highContext:
      'Above-range hemoglobin is occasionally seen with mild dehydration or altitude; your clinician can clarify if follow-up is needed.',
    lowContext:
      'Low hemoglobin indicates anemia, which often causes exhaustion, dizziness, or shortness of breath — especially if you have experienced heavy bleeding.',
    optimalContext:
      'Healthy oxygen-carrying red blood cell levels, helping rule out anemia as a cause of fatigue.',
  },
  {
    canonical: 'Ferritin',
    displayLabel: 'Ferritin (Iron Stores)',
    aliases: ['ferritin', 'serum ferritin', 's.ferritin'],
    category: 'thyroid_iron',
    categoryLabel: 'Iron & Blood',
    low: 15,
    high: 150,
    unit: 'ng/mL',
    plainSummary:
      'Ferritin reflects your body’s stored iron reserves. Iron stores can drop before hemoglobin falls, contributing to tiredness, hair shedding, and restless legs.',
    highContext:
      'Elevated ferritin can sometimes rise temporarily with inflammation or high iron intake; review with your doctor in context.',
    lowContext:
      'Low ferritin means iron reserves are running low, frequently linked to heavy perimenopausal periods. Targeted iron support with your doctor can help restore energy.',
    optimalContext:
      'Adequate stored iron reserves to support steady energy, concentration, and hair health.',
  },
  {
    canonical: 'Testosterone',
    displayLabel: 'Total Testosterone',
    aliases: ['testosterone', 'total testosterone', 's.testosterone'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 15,
    high: 70,
    unit: 'ng/dL',
    plainSummary:
      'Women produce small, important amounts of testosterone that support muscle strength, bone density, mood vitality, and libido.',
    highContext:
      'Elevated testosterone can be associated with PCOS patterns, irregular cycles, or excess androgen symptoms and is worth discussing with your gynecologist.',
    lowContext:
      'Lower levels can gradually occur with age and may sometimes correlate with reduced libido or vitality.',
    optimalContext:
      'Within the typical female reference range for balanced musculoskeletal and mood support.',
  },
  {
    canonical: 'LH',
    displayLabel: 'LH (Luteinizing Hormone)',
    aliases: ['lh', 'luteinizing hormone', 's.lh', 'serum lh'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 2.0,
    high: 15.0,
    unit: 'mIU/mL',
    plainSummary:
      'LH works alongside FSH to coordinate ovulation and ovarian hormone production. Clinicians often compare the LH-to-FSH ratio.',
    highContext:
      'Elevated LH occurs naturally during mid-cycle ovulation, in postmenopause, or in PCOS patterns when LH rises disproportionately to FSH.',
    lowContext:
      'Lower LH values are common in certain cycle phases or with hormonal medications.',
    optimalContext: 'Within the standard baseline female reference interval.',
  },
  {
    canonical: 'AMH',
    displayLabel: 'AMH (Anti-Müllerian Hormone)',
    aliases: ['amh', 'anti-mullerian hormone', 'anti-müllerian hormone'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 1.0,
    high: 4.0,
    unit: 'ng/mL',
    plainSummary:
      'AMH reflects remaining ovarian follicle reserve. It naturally declines over the reproductive years and becomes very low approaching menopause.',
    highContext:
      'Higher AMH is commonly associated with higher follicle counts, including PCOS patterns.',
    lowContext:
      'Very low AMH aligns with diminished ovarian reserve, late perimenopause, postmenopause, or premature ovarian insufficiency (POI) depending on your age.',
    optimalContext: 'Within the typical adult female reference interval.',
  },
  {
    canonical: 'Vitamin D3',
    displayLabel: 'Vitamin D (25-OH)',
    aliases: [
      'vitamin d',
      'vitamin d3',
      '25-oh vitamin d',
      'vit d',
      'vit d3',
      'vitamin d total',
      '25-hydroxy vitamin d',
    ],
    category: 'thyroid_iron',
    categoryLabel: 'Nutrient',
    low: 30,
    high: 100,
    unit: 'ng/mL',
    plainSummary:
      'Vitamin D is essential for calcium absorption, protecting bone density as estrogen declines, and supporting mood and immune resilience.',
    highContext:
      'Above-range Vitamin D usually reflects high-dose supplementation; your doctor can help adjust your daily dose.',
    lowContext:
      'Insufficient Vitamin D is very common in midlife and worth replenishing to protect long-term bone strength.',
    optimalContext: 'Healthy Vitamin D levels supporting bone density and everyday vitality.',
  },
  {
    canonical: 'Vitamin B12',
    displayLabel: 'Vitamin B12',
    aliases: ['vitamin b12', 'vit b12', 'cyanocobalamin', 'b12'],
    category: 'thyroid_iron',
    categoryLabel: 'Nutrient',
    low: 200,
    high: 900,
    unit: 'pg/mL',
    plainSummary:
      'Vitamin B12 supports nerve function, red blood cell production, and mental clarity. Low B12 can mimic perimenopausal brain fog and fatigue.',
    highContext: 'Higher B12 levels commonly reflect multivitamin or B-complex supplementation.',
    lowContext:
      'Low B12 can contribute to fatigue, tingling, or memory fog and is easily addressed with your doctor.',
    optimalContext: 'Healthy Vitamin B12 stores supporting energy and cognitive clarity.',
  },
  {
    canonical: 'Fasting Glucose',
    displayLabel: 'Fasting Glucose',
    aliases: ['fasting glucose', 'fasting blood sugar', 'fbs', 'glucose fasting', 'fbg'],
    category: 'metabolic',
    categoryLabel: 'Metabolic',
    low: 70,
    high: 99,
    unit: 'mg/dL',
    plainSummary:
      'Measures baseline blood sugar after fasting. Shifting estrogen levels during midlife can subtly affect insulin sensitivity.',
    highContext:
      'Above-range fasting glucose suggests reviewing nutrition, movement, and follow-up HbA1c with your doctor.',
    lowContext: 'Slightly lower fasting glucose can happen after extended fasting.',
    optimalContext: 'Balanced baseline fasting blood sugar.',
  },
  {
    canonical: 'HbA1c',
    displayLabel: 'HbA1c (3-Month Blood Sugar)',
    aliases: ['hba1c', 'glycated hemoglobin', 'glycosylated hemoglobin', 'a1c'],
    category: 'metabolic',
    categoryLabel: 'Metabolic',
    low: 4.0,
    high: 5.6,
    unit: '%',
    plainSummary:
      'HbA1c reflects your average blood sugar over the past 2–3 months, helping track cardiometabolic health through menopause.',
    highContext:
      'Elevated HbA1c points toward insulin resistance or prediabetes/diabetes thresholds; discuss personalized preventive steps with your clinician.',
    lowContext: 'Below-range HbA1c is uncommon and can occasionally reflect recent red cell changes.',
    optimalContext: 'Average 3-month blood sugar sits in a healthy metabolic range.',
  },
  {
    canonical: 'Total Cholesterol',
    displayLabel: 'Total Cholesterol',
    aliases: ['total cholesterol', 'cholesterol total', 'serum cholesterol'],
    category: 'metabolic',
    categoryLabel: 'Metabolic',
    low: 120,
    high: 200,
    unit: 'mg/dL',
    plainSummary:
      'Tracks overall circulating cholesterol. Because estrogen helps maintain favorable lipid levels, doctors monitor lipids during menopause.',
    highContext:
      'Higher total cholesterol is best interpreted alongside HDL, LDL, and triglycerides to assess overall heart health.',
    lowContext: 'Lower total cholesterol is generally reassuring unless accompanied by other symptoms.',
    optimalContext: 'Total cholesterol sits within the desirable cardiometabolic reference range.',
  },
  {
    canonical: 'HDL',
    displayLabel: 'HDL Cholesterol',
    aliases: ['hdl', 'hdl cholesterol', 'high density lipoprotein'],
    category: 'metabolic',
    categoryLabel: 'Metabolic',
    low: 50,
    high: 90,
    unit: 'mg/dL',
    plainSummary:
      'HDL is protective cholesterol that helps clear excess lipids from the bloodstream and supports long-term heart health.',
    highContext: 'Higher HDL levels are typically favorable for cardiovascular protection.',
    lowContext: 'Lower HDL can often be improved through regular movement and healthy dietary fats.',
    optimalContext: 'Protective HDL cholesterol is well supported.',
  },
  {
    canonical: 'LDL',
    displayLabel: 'LDL Cholesterol',
    aliases: ['ldl', 'ldl cholesterol', 'low density lipoprotein'],
    category: 'metabolic',
    categoryLabel: 'Metabolic',
    low: 50,
    high: 100,
    unit: 'mg/dL',
    plainSummary:
      'LDL carries cholesterol to tissues and can rise modestly as estrogen declines during menopause.',
    highContext:
      'Elevated LDL is a common midlife change that responds well to fiber-rich nutrition, exercise, and clinician-guided prevention.',
    lowContext: 'Low LDL is generally considered heart-protective.',
    optimalContext: 'LDL cholesterol sits comfortably in a heart-healthy range.',
  },
  {
    canonical: 'Triglycerides',
    displayLabel: 'Triglycerides',
    aliases: ['triglycerides', 'serum triglycerides', 'tg'],
    category: 'metabolic',
    categoryLabel: 'Metabolic',
    low: 50,
    high: 150,
    unit: 'mg/dL',
    plainSummary:
      'Triglycerides reflect circulating energy fats and are closely linked to metabolic health and carbohydrate balance.',
    highContext:
      'Higher triglycerides can respond quickly to adjusting refined sugars, alcohol, omega-3 intake, and activity.',
    lowContext: 'Lower triglycerides are typically favorable.',
    optimalContext: 'Within a healthy fasting cardiometabolic range.',
  },
  {
    canonical: 'Calcium',
    displayLabel: 'Serum Calcium',
    aliases: ['calcium', 'serum calcium', 'calcium total', 's.calcium'],
    category: 'thyroid_iron',
    categoryLabel: 'Nutrient',
    low: 8.5,
    high: 10.5,
    unit: 'mg/dL',
    plainSummary:
      'Supports bone remodeling, nerve signaling, and muscle comfort — an essential marker in midlife bone care.',
    highContext:
      'Elevated serum calcium warrants a routine check with your clinician to review parathyroid and vitamin D balance.',
    lowContext: 'Lower calcium should be reviewed alongside Vitamin D and nutrition.',
    optimalContext: 'Balanced circulating calcium levels.',
  },
  {
    canonical: 'CA-125',
    displayLabel: 'CA-125',
    aliases: ['ca-125', 'ca 125', 'cancer antigen 125'],
    category: 'hormones',
    categoryLabel: 'Gynecologic',
    low: 0,
    high: 35,
    unit: 'U/mL',
    plainSummary:
      'A specialized gynecologic protein marker that clinicians interpret strictly alongside pelvic imaging and clinical history.',
    highContext:
      'CA-125 can rise for many benign reasons such as fibroids or inflammation, as well as conditions requiring specialist review. Always follow up directly with your gynecologist.',
    lowContext: 'Within the expected normal baseline range.',
    optimalContext: 'Within the standard reference range.',
  },
  {
    canonical: 'Progesterone',
    displayLabel: 'Progesterone',
    aliases: ['progesterone', 'serum progesterone'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 0.2,
    high: 15.0,
    unit: 'ng/mL',
    plainSummary:
      'Progesterone rises after ovulation, helping balance estrogen, calm the nervous system, and regulate menstrual flow.',
    highContext: 'Elevated progesterone typically reflects the post-ovulation (luteal) phase or progesterone therapy.',
    lowContext: 'Low progesterone is common when ovulation becomes less frequent during perimenopause.',
    optimalContext: 'Within typical baseline ranges depending on cycle phase.',
  },
  {
    canonical: 'Prolactin',
    displayLabel: 'Prolactin',
    aliases: ['prolactin', 'serum prolactin'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 4.8,
    high: 23.3,
    unit: 'ng/mL',
    plainSummary:
      'A pituitary hormone sometimes checked to rule out other causes of irregular or missed periods.',
    highContext:
      'Mild elevations can occur with stress, poor sleep, or certain medications; persistent elevations are reviewed by your doctor.',
    lowContext: 'Lower values are typically not clinically concerning on their own.',
    optimalContext: 'Within the typical adult female reference interval.',
  },
  {
    canonical: 'DHEA-S',
    displayLabel: 'DHEA-S',
    aliases: ['dhea-s', 'dheas', 'dhea sulfate'],
    category: 'hormones',
    categoryLabel: 'Hormone',
    low: 35,
    high: 430,
    unit: 'µg/dL',
    plainSummary:
      'An adrenal hormone precursor involved in energy, mood resilience, and androgen balance.',
    highContext: 'Above-range DHEA-S may be reviewed alongside testosterone and cycle history.',
    lowContext: 'DHEA-S gradually declines with age as a normal physiological pattern.',
    optimalContext: 'Within the expected female reference interval.',
  },
];

interface ResolvedPatientBiomarker {
  key: string;
  canonicalName: string;
  displayName: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
  flag: 'normal' | 'high' | 'low';
  isAbnormal: boolean;
  isVerified: boolean;
  category: BiomarkerCategory;
  categoryLabel: string;
  reportDate: string;
  reportFileName: string;
  plainSummary: string;
  readingContext: string;
}

interface NormalizedReport {
  id: string;
  file_name: string;
  report_date: string | null;
  created_at?: string | null;
  status: string;
  analytes: any[];
}

function findGuide(name: string): BiomarkerClinicalGuide | null {
  const norm = String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .trim();
  if (!norm) return null;
  for (const guide of BIOMARKER_GUIDES) {
    if (guide.canonical.toLowerCase() === norm || guide.aliases.includes(norm)) {
      return guide;
    }
  }
  for (const guide of BIOMARKER_GUIDES) {
    if (guide.aliases.some((alias) => norm.includes(alias) && alias.length >= 3)) {
      return guide;
    }
  }
  return null;
}

function formatDateLabel(raw?: string | null): string {
  if (!raw) return 'Date pending';
  const iso = String(raw).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return String(raw);
}

function normalizeLabDataInput(input: any[]): NormalizedReport[] {
  if (!Array.isArray(input) || input.length === 0) return [];
  // Support standard LabReport[] where items contain `analytes` array
  if (input.some((item) => item && Array.isArray(item.analytes))) {
    return input.map((r, idx) => ({
      id: String(r.id || `report-${idx}`),
      file_name: r.file_name || 'Lab Panel',
      report_date: r.report_date || r.created_at || null,
      created_at: r.created_at || null,
      status: r.status || 'verified',
      analytes: Array.isArray(r.analytes) ? r.analytes : [],
    }));
  }
  // Backward compatibility if a flat array of analytes is passed
  return [
    {
      id: 'passed-lab-data',
      file_name: 'Uploaded Lab Panel',
      report_date: null,
      status: 'verified',
      analytes: input,
    },
  ];
}

function resolvePatientBiomarker(
  analyte: any,
  report: NormalizedReport
): ResolvedPatientBiomarker {
  const rawName = String(analyte?.analyte_name || analyte?.name || 'Biomarker').trim();
  const guide = findGuide(rawName);
  const canonicalName = guide?.canonical || rawName;
  const value = Number(analyte?.numeric_value ?? analyte?.val ?? NaN);

  const backendLow =
    analyte?.reference_range_low != null && Number.isFinite(Number(analyte.reference_range_low))
      ? Number(analyte.reference_range_low)
      : null;
  const backendHigh =
    analyte?.reference_range_high != null && Number.isFinite(Number(analyte.reference_range_high))
      ? Number(analyte.reference_range_high)
      : null;
  const hasBackendRange = backendLow !== null && backendHigh !== null && backendHigh > backendLow;

  const low = hasBackendRange ? backendLow : guide ? guide.low : backendLow;
  const high = hasBackendRange ? backendHigh : guide ? guide.high : backendHigh;
  const hasEffectiveRange = low !== null && high !== null && high > low;

  const backendUnit = typeof analyte?.unit === 'string' ? analyte.unit.trim() : '';
  const unit = backendUnit || guide?.unit || '';

  const rawFlag = String(analyte?.flag || '').toLowerCase();
  let flag: 'normal' | 'high' | 'low' = 'normal';

  if (hasEffectiveRange && Number.isFinite(value)) {
    if (value > high!) {
      flag = 'high';
    } else if (value < low!) {
      flag = 'low';
    } else if (
      hasBackendRange &&
      (rawFlag === 'high' || rawFlag === 'elevated' || rawFlag === 'low')
    ) {
      flag = rawFlag === 'low' ? 'low' : 'high';
    } else {
      flag = 'normal';
    }
  } else if (rawFlag === 'high' || rawFlag === 'elevated' || rawFlag === 'critical') {
    flag = 'high';
  } else if (rawFlag === 'low') {
    flag = 'low';
  }

  const isVerified =
    report.status === 'verified' || Boolean(analyte?.is_verified_by_user);

  const plainSummary =
    guide?.plainSummary ||
    'This laboratory biomarker provides additional context for your clinician when reviewing your overall midlife health and symptom patterns.';
  const readingContext = guide
    ? flag === 'high'
      ? guide.highContext
      : flag === 'low'
      ? guide.lowContext
      : guide.optimalContext
    : flag === 'normal'
    ? 'This value falls within the expected reference interval. Your doctor will consider it alongside your symptoms.'
    : 'This reading sits outside the standard reference interval. Discuss what it means for your care plan at your next visit.';

  return {
    key: canonicalName.toLowerCase(),
    canonicalName,
    displayName: guide?.displayLabel || rawName,
    value,
    unit,
    low,
    high,
    flag,
    isAbnormal: flag !== 'normal',
    isVerified,
    category: guide?.category || 'metabolic',
    categoryLabel: guide?.categoryLabel || 'Biomarker',
    reportDate: formatDateLabel(report.report_date || report.created_at),
    reportFileName: report.file_name || 'Lab Panel',
    plainSummary,
    readingContext,
  };
}

function newestFirst(reports: NormalizedReport[]): NormalizedReport[] {
  return [...reports].sort((a, b) =>
    String(b.report_date || b.created_at || '').localeCompare(String(a.report_date || a.created_at || ''))
  );
}

/** The latest reading of each marker: verified reports first, then pending ones for the rest. */
function latestReadings(sortedReports: NormalizedReport[]): ResolvedPatientBiomarker[] {
  const byKey = new Map<string, ResolvedPatientBiomarker>();

  // First pass: verified reports (newest first)
  for (const report of sortedReports) {
    if (report.status !== 'verified') continue;
    for (const analyte of report.analytes || []) {
      const resolved = resolvePatientBiomarker(analyte, report);
      if (!Number.isFinite(resolved.value)) continue;
      if (!byKey.has(resolved.key)) {
        byKey.set(resolved.key, resolved);
      }
    }
  }

  // Second pass: pending reports for analytes not yet covered by a verified report
  for (const report of sortedReports) {
    if (report.status === 'verified') continue;
    for (const analyte of report.analytes || []) {
      const resolved = resolvePatientBiomarker(analyte, report);
      if (!Number.isFinite(resolved.value)) continue;
      if (!byKey.has(resolved.key)) {
        byKey.set(resolved.key, resolved);
      }
    }
  }

  return Array.from(byKey.values());
}

/**
 * Counts for a glance somewhere else (the Care tab): the same panels and the same markers this
 * card lists, so the two can never disagree. It counts; it judges nothing.
 */
export function summarizeLabReports(input: any[]): {
  panels: number;
  verifiedPanels: number;
  pendingPanels: number;
  markers: number;
  verifiedMarkers: number;
  flaggedMarkers: number;
} {
  const reports = normalizeLabDataInput(input || []);
  const readings = latestReadings(newestFirst(reports));
  const verifiedPanels = reports.filter((report) => report.status === 'verified').length;
  return {
    panels: reports.length,
    verifiedPanels,
    pendingPanels: reports.length - verifiedPanels,
    markers: readings.length,
    verifiedMarkers: readings.filter((marker) => marker.isVerified).length,
    flaggedMarkers: readings.filter((marker) => marker.isAbnormal).length,
  };
}

export const BiomarkerGaugesCard: React.FC<BiomarkerGaugesCardProps> = ({
  labData,
  onUploadLab,
  refreshKey,
}) => {
  const hasExplicitLabData = Array.isArray(labData) && labData.length > 0;
  const [reports, setReports] = useState<NormalizedReport[]>(() =>
    hasExplicitLabData ? normalizeLabDataInput(labData!) : []
  );
  const [isLoading, setIsLoading] = useState<boolean>(!hasExplicitLabData);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<FilterTab>('all');
  const [expandedGuides, setExpandedGuides] = useState<Record<string, boolean>>({});
  const hasFetchedRef = useRef(false);

  const fetchReports = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await api.listLabReports();
      setReports(normalizeLabDataInput(data || []));
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load lab reports right now.');
      setReports([]);
    } finally {
      hasFetchedRef.current = true;
      setIsLoading(false);
    }
  }, []);

  // Loads the vault on mount and again whenever `refreshKey` changes (e.g. a lab was
  // just verified), so newly verified markers show up without leaving the page.
  // Refreshes keep the current readings on screen; only the very first load shows a skeleton.
  useEffect(() => {
    if (hasExplicitLabData) {
      setReports(normalizeLabDataInput(labData!));
      setIsLoading(false);
      setLoadError(null);
      return;
    }

    let active = true;
    const isFirstLoad = !hasFetchedRef.current;
    const load = async () => {
      if (isFirstLoad) setIsLoading(true);
      setLoadError(null);
      try {
        const data = await api.listLabReports();
        if (active) {
          setReports(normalizeLabDataInput(data || []));
        }
      } catch (err: any) {
        if (active && isFirstLoad) {
          setLoadError(err?.message || 'Unable to load lab reports right now.');
          setReports([]);
        }
      } finally {
        if (active) {
          hasFetchedRef.current = true;
          setIsLoading(false);
        }
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [hasExplicitLabData, labData, refreshKey]);

  const sortedReports = useMemo(() => {
    return [...reports].sort((a, b) =>
      String(b.report_date || b.created_at || '').localeCompare(
        String(a.report_date || a.created_at || '')
      )
    );
  }, [reports]);

  // Extract latest reading per biomarker, preferring verified readings first
  const latestBiomarkers = useMemo<ResolvedPatientBiomarker[]>(
    () =>
      latestReadings(sortedReports).sort((a, b) => {
        if (a.isAbnormal !== b.isAbnormal) return a.isAbnormal ? -1 : 1;
        return a.canonicalName.localeCompare(b.canonicalName);
      }),
    [sortedReports]
  );

  const verifiedBiomarkerCount = useMemo(
    () => latestBiomarkers.filter((m) => m.isVerified).length,
    [latestBiomarkers]
  );
  const watchCount = useMemo(
    () => latestBiomarkers.filter((m) => m.isAbnormal).length,
    [latestBiomarkers]
  );
  const optimalCount = latestBiomarkers.length - watchCount;
  const inRangePct =
    latestBiomarkers.length > 0
      ? Math.round((optimalCount / latestBiomarkers.length) * 100)
      : 0;
  const verifiedPct =
    latestBiomarkers.length > 0
      ? Math.round((verifiedBiomarkerCount / latestBiomarkers.length) * 100)
      : 0;

  const hormonesCount = useMemo(
    () => latestBiomarkers.filter((m) => m.category === 'hormones').length,
    [latestBiomarkers]
  );
  const thyroidIronCount = useMemo(
    () => latestBiomarkers.filter((m) => m.category === 'thyroid_iron').length,
    [latestBiomarkers]
  );

  const filteredBiomarkers = useMemo(() => {
    if (categoryFilter === 'hormones') {
      return latestBiomarkers.filter((m) => m.category === 'hormones');
    }
    if (categoryFilter === 'thyroid_iron') {
      return latestBiomarkers.filter((m) => m.category === 'thyroid_iron');
    }
    if (categoryFilter === 'out_of_range') {
      return latestBiomarkers.filter((m) => m.isAbnormal);
    }
    return latestBiomarkers;
  }, [latestBiomarkers, categoryFilter]);

  const latestReportDate = sortedReports[0]
    ? formatDateLabel(sortedReports[0].report_date || sortedReports[0].created_at)
    : null;

  const toggleGuide = (key: string) => {
    setExpandedGuides((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  if (isLoading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 mc-studio-card p-6 space-y-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-11 w-20" />
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-2.5 w-full rounded-full" />
          </div>
          <div className="lg:col-span-7 mc-studio-card p-6 space-y-4">
            <Skeleton className="h-5 w-52" />
            <Skeleton className="h-3.5 w-full rounded-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-9 w-72 rounded-xl" />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="mc-studio-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-24 rounded-full" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mc-studio-card p-6">
        <EmptyState
          icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
          title="Couldn’t load your lab panels"
          description={loadError}
          action={
              <button
                type="button"
                onClick={fetchReports}
                className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Try again</span>
            </button>
          }
        />
      </div>
    );
  }

  if (sortedReports.length === 0) {
    return (
      <div className="mc-studio-card p-6">
        <EmptyState
          icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
          title="No blood test panels uploaded yet"
          description="Upload a PDF or photo of your bloodwork to unlock personalized menopause hormone, thyroid, and iron reference-range tracking alongside your daily symptoms."
          action={
            onUploadLab ? (
              <button
                type="button"
                onClick={onUploadLab}
                className="mc-press h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-2 shadow-warm-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload Lab Report</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--primary)] bg-[var(--accent-wash)] border border-[var(--accent-border)] px-3.5 py-1.5 rounded-full">
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Use “Upload Lab Report” above to add your first panel</span>
              </span>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Biomarker Overview Bento (12-col split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mc-stagger">
        {/* Left 5 Cols — Deep Eucalyptus Focal Card */}
        <section
          aria-label="Verified Biomarker Overview"
          className="lg:col-span-5 mc-studio-card mc-finish-eucalyptus p-4 sm:p-6 relative overflow-hidden flex flex-col justify-between gap-5"
        >
          <BotanicalWatermark className="w-44 h-36 absolute -bottom-3 -right-4 text-current opacity-85" />

          <div className="relative z-10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold opacity-85">
                <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verified Biomarkers</span>
              </span>
              {latestReportDate && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums"
                  style={{
                    backgroundColor:
                      'color-mix(in srgb, var(--text-on-accent) 16%, transparent)',
                  }}
                >
                  Latest · {latestReportDate}
                </span>
              )}
            </div>

            <div className="pt-1">
              <div className="font-sans text-[44px] font-semibold tracking-[-0.03em] leading-none">
                <AnimatedNumber value={verifiedBiomarkerCount} />
              </div>
              <p className="text-[13px] opacity-85 mt-1.5">
                {verifiedBiomarkerCount > 0
                  ? `${optimalCount} optimal · ${watchCount} to watch with your doctor`
                  : `${latestBiomarkers.length} extracted · awaiting verification`}
              </p>
            </div>
          </div>

          {/* Frosted Verification Progress Indicator */}
          <div className="relative z-10 space-y-2">
            <div
              className="flex items-center justify-between text-[11.5px] opacity-85 pt-3 border-t tabular-nums"
              style={{
                borderColor:
                  'color-mix(in srgb, var(--text-on-accent) 18%, transparent)',
              }}
            >
              <span>Confirmed readings</span>
              <span className="font-semibold">
                {verifiedBiomarkerCount}/{latestBiomarkers.length} verified ({verifiedPct}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={verifiedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Verified biomarker progress"
              className="w-full h-2.5 rounded-full p-[2px] overflow-hidden backdrop-blur-sm"
              style={{
                backgroundColor:
                  'color-mix(in srgb, var(--text-on-accent) 18%, transparent)',
              }}
            >
              <div
                className="h-full rounded-full mc-bar-grow-x"
                style={{
                  width: `${verifiedPct > 0 ? Math.max(verifiedPct, 8) : 0}%`,
                  backgroundColor:
                    'color-mix(in srgb, var(--text-on-accent) 90%, transparent)',
                }}
              />
            </div>
          </div>
        </section>

        {/* Right 7 Cols — In-Range Wellness Summary Card */}
        <section
          aria-label="In-Range Wellness Summary"
          className="lg:col-span-7 mc-studio-card p-4 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="font-sans text-[15.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  In-Range Wellness Summary
                </h3>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                  {optimalCount} of {latestBiomarkers.length} tracked{' '}
                  {latestBiomarkers.length === 1 ? 'biomarker' : 'biomarkers'} within typical
                  reference range
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-sans text-[22px] font-semibold text-[var(--text-primary)] tabular-nums">
                  <AnimatedNumber value={inRangePct} suffix="%" />
                </span>
                <StatusPill tone={watchCount === 0 ? 'positive' : 'caution'} dot>
                  {watchCount === 0 ? 'All optimal' : `${watchCount} watch`}
                </StatusPill>
              </div>
            </div>

            <HatchedProgressBar
              valuePct={inRangePct}
              tone={watchCount === 0 ? 'primary' : inRangePct >= 50 ? 'soft' : 'caution'}
              ariaLabel="Biomarkers within typical reference range"
            />

            <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed text-pretty">
              Lab results are best interpreted alongside your symptoms and cycle stage with your
              doctor. Shifts in hormones like FSH or Estradiol are often a normal part of the
              menopause transition.
            </p>
          </div>

          {/* Category filter: compact labels + horizontal scroll safety on 360px/390px */}
          <div className="min-w-0 -mx-1 px-1 py-1 overflow-x-auto overscroll-x-contain scrollbar-none">
            <SegmentedControl<FilterTab>
              size="sm"
              ariaLabel="Filter biomarkers by category"
              value={categoryFilter}
              onChange={setCategoryFilter}
              className="min-w-0"
              options={[
                { value: 'all', label: 'All', badge: latestBiomarkers.length },
                { value: 'hormones', label: 'Hormones', badge: hormonesCount },
                { value: 'thyroid_iron', label: 'Thyroid & Iron', badge: thyroidIronCount },
                { value: 'out_of_range', label: 'Flagged', badge: watchCount },
              ]}
            />
          </div>
        </section>
      </div>

      {/* Interactive Biomarker Range Cards */}
      {latestBiomarkers.length === 0 ? (
        <div className="mc-studio-card p-6">
          <EmptyState
            compact
            icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
            title="No individual biomarkers extracted yet"
            description="Your uploaded lab panel is saved below. Once analytes are extracted and verified, interactive range bars will appear here."
          />
        </div>
      ) : filteredBiomarkers.length === 0 ? (
        <div className="mc-studio-card p-6">
          <EmptyState
            compact
            icon={<CheckCircle2 className="w-5 h-5" aria-hidden="true" />}
            title={
              categoryFilter === 'out_of_range'
                ? 'All tracked biomarkers are in range'
                : 'No biomarkers in this category yet'
            }
            description={
              categoryFilter === 'out_of_range'
                ? 'Every biomarker in your latest panels currently sits within standard reference ranges.'
                : 'None of your uploaded panels include markers in this category yet.'
            }
            action={
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--accent-wash)] hover:bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--primary)] text-[12px] font-semibold transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                Show all biomarkers
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mc-stagger">
          {filteredBiomarkers.map((marker) => {
            const isExpanded = Boolean(expandedGuides[marker.key]);

            return (
              <article
                key={marker.key}
                className="mc-studio-card p-4 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  {/* Category & Verification Micro-Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-tint)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                        {marker.categoryLabel}
                      </span>
                      {!marker.isVerified && (
                        <StatusPill tone="caution" dot>
                          Needs Verification
                        </StatusPill>
                      )}
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                      {marker.reportDate}
                    </span>
                  </div>

                  {/* Streamlined 2-Row Visual Reference-Range Gauge */}
                  <BiomarkerRangeBar
                    variant="inline"
                    name={marker.displayName}
                    value={marker.value}
                    unit={marker.unit}
                    low={marker.low}
                    high={marker.high}
                    flag={marker.flag}
                  />
                </div>

                {/* Expandable Plain-English Menopause Guide */}
                <div className="pt-2.5 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={() => toggleGuide(marker.key)}
                    aria-expanded={isExpanded}
                    className="w-full min-h-[40px] flex items-center justify-between gap-2 text-left text-[12px] font-semibold text-[var(--primary)] hover:opacity-85 transition-opacity cursor-pointer rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>What does this mean?</span>
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-2.5 space-y-2 text-[12px] leading-relaxed text-[var(--text-secondary)] text-pretty">
                      <p>{marker.plainSummary}</p>
                      <p className="text-[var(--text-primary)] bg-[var(--surface-tint)] border border-[var(--border-hairline)] rounded-xl px-3 py-2">
                        {marker.readingContext}
                      </p>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Uploaded Lab Panels History Card */}
      <section aria-label="Uploaded Lab Panels History" className="mc-studio-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[var(--border-hairline)]">
          <div>
            <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
              Uploaded Lab Panels
            </h3>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5 tabular-nums">
              {sortedReports.length} {sortedReports.length === 1 ? 'panel' : 'panels'} stored
              privately for your care team
            </p>
          </div>

          {onUploadLab && (
            <button
              type="button"
              onClick={onUploadLab}
              className="mc-press min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[12px] font-semibold text-[var(--primary)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload another</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {sortedReports.map((report) => {
            const isVerified = report.status === 'verified';
            const analyteCount = (report.analytes || []).length;
            const flaggedInReport = (report.analytes || []).filter(
              (a) => resolvePatientBiomarker(a, report).isAbnormal
            ).length;

            return (
              <div
                key={report.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                      {report.file_name || 'Lab Report'}
                    </p>
                    <p className="text-[12px] text-[var(--text-muted)] tabular-nums">
                      {formatDateLabel(report.report_date || report.created_at)} · {analyteCount}{' '}
                      {analyteCount === 1 ? 'analyte' : 'analytes'}
                      {flaggedInReport > 0
                        ? ` · ${flaggedInReport} to discuss`
                        : analyteCount > 0
                        ? ' · All in range'
                        : ''}
                    </p>
                  </div>
                </div>

                <StatusPill tone={isVerified ? 'positive' : 'caution'} dot>
                  {isVerified ? 'Verified' : 'Needs Verification'}
                </StatusPill>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
