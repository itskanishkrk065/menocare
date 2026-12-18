/**
 * Pure deterministic metric selectors shared identically by both Chart (Visual)
 * and Summary views of every dashboard component.
 */
import type { DashboardRuntimeContext, DashboardComponentConfig } from './types';

function formatLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLocalTodayISO(): string {
  return formatLocalISO(new Date());
}

function scoreToSeverity(score: number | null, maxScale: number): { label: string } {
  if (score === null || score === undefined) return { label: 'Not recorded' };
  const ratio = score / maxScale;
  if (ratio <= 0.34) return { label: 'Mild' };
  if (ratio <= 0.67) return { label: 'Moderate' };
  return { label: 'Higher' };
}

export function getStatusMetrics(ctx: DashboardRuntimeContext) {
  const { overall_summary, period } = ctx.overview;
  const score = overall_summary.avg_daily_burden;
  const prevScore = overall_summary.prev_avg_daily_burden;
  const delta = overall_summary.burden_delta;
  const dir = overall_summary.direction;
  const severity = scoreToSeverity(score, 24);
  const label =
    dir === 'improving'
      ? 'Easing'
      : dir === 'worsening'
      ? 'Higher'
      : dir === 'stable'
      ? 'Steady'
      : 'Not enough data';
  const headline =
    dir === 'improving'
      ? "You're doing better"
      : dir === 'worsening'
      ? 'Symptoms stronger lately'
      : dir === 'stable'
      ? 'Things have been steady'
      : 'Log more days for trend';
  return {
    score,
    prevScore,
    delta,
    dir,
    severityLabel: severity.label,
    chipLabel: label,
    headline,
    completeDays: period.complete_days,
    totalDays: period.days,
  };
}

export function getCheckInMetrics(ctx: DashboardRuntimeContext) {
  const { period, data_quality } = ctx.overview;
  const doneToday = data_quality.has_checked_in_today;
  const latestDate = period.latest_complete_date || period.latest_recorded_date || null;
  const total = 13;
  let answered = 0;
  if (doneToday) {
    answered = total;
  } else if (ctx.todayStatus === 'incomplete') {
    const todayIso = period.end_date || getLocalTodayISO();
    const todayRec = (ctx.history || []).find(
      (h) => String(h?.date || h?.assessment_date || '').slice(0, 10) === todayIso
    );
    if (todayRec?.responses && typeof todayRec.responses === 'object') {
      answered = Math.min(total, Object.keys(todayRec.responses).length);
    }
  }
  return {
    doneToday,
    answered,
    total,
    remaining: Math.max(0, total - answered),
    latestDate,
    loggedDays: period.logged_days,
    totalDays: period.days,
  };
}

export function getDistributionMetrics(ctx: DashboardRuntimeContext) {
  const dist = ctx.overview.distribution || [];
  const totalPoints = dist.reduce((acc, d) => acc + (d.burden_points || 0), 0);
  const sorted = [...dist].sort((a, b) => b.share_pct - a.share_pct);
  return {
    totalPoints,
    topGroup: sorted[0] || null,
    items: sorted.map((d) => ({
      group:
        d.group === 'Vasomotor'
          ? 'Hot flashes & night sweats'
          : d.group,
      points: d.burden_points,
      sharePct: d.share_pct,
    })),
  };
}

export function getSleepMetrics(ctx: DashboardRuntimeContext) {
  const sl = ctx.overview.daily_life.sleep;
  const row = ctx.overview.symptom_ranking.find((s) => s.code === 'SL_SQ') || null;
  const points = (ctx.overview.time_series['SL_SQ'] || []).slice(-30);
  return {
    reportedDays: sl.reported_days,
    assessedDays: sl.assessed_days,
    avgSeverity: sl.avg_severity_when_reported,
    severityLabel: scoreToSeverity(sl.avg_severity_when_reported, 4).label,
    delta: row ? row.delta_avg_intensity : 0,
    direction: row ? row.direction : 'insufficient_data',
    points,
  };
}

export function getHotFlashMetrics(ctx: DashboardRuntimeContext) {
  const startIso = ctx.overview.period.start_date;
  const endIso = ctx.overview.period.end_date;
  const periodHistory = ctx.history.filter((h) => {
    const d = h?.date || h?.assessment_date;
    return typeof d === 'string' && d >= startIso && d <= endIso;
  });
  const totalEvents = periodHistory.reduce(
    (acc, h) => acc + (typeof h?.hot_flashes === 'number' ? h.hot_flashes : 0),
    0
  );
  const hasEventRecords = periodHistory.some((h) => typeof h?.hot_flashes === 'number');
  const hfRow = ctx.overview.symptom_ranking.find((s) => s.code === 'VM_HF') || null;
  const points = (ctx.overview.time_series['VM_HF'] || []).slice(-30);
  return {
    totalEvents,
    hasEventRecords,
    completeDays: ctx.overview.period.complete_days,
    reportedDays: hfRow?.reported_days ?? 0,
    assessedDays: hfRow?.assessed_days ?? 0,
    avgSeverity: hfRow?.avg_severity_when_reported ?? 0,
    severityLabel: hfRow ? scoreToSeverity(hfRow.avg_severity_when_reported, 4).label : 'None',
    delta: hfRow?.delta_avg_intensity ?? 0,
    points,
  };
}

export function getMoodEnergyMetrics(ctx: DashboardRuntimeContext) {
  const codes = [
    { code: 'PS_MD', label: 'Mood' },
    { code: 'PS_AX', label: 'Anxiety' },
    { code: 'PH_FT', label: 'Fatigue' },
  ];
  return codes.map((c) => {
    const row = ctx.overview.symptom_ranking.find((s) => s.code === c.code) || null;
    const points = (ctx.overview.time_series[c.code] || []).slice(-14);
    return {
      code: c.code,
      label: c.label,
      avg: row ? Number(row.avg_intensity_across_assessed.toFixed(1)) : null,
      delta: row ? Number(row.delta_avg_intensity.toFixed(1)) : 0,
      direction: row?.direction || 'insufficient_data',
      points,
    };
  });
}

export function getCycleMetrics(ctx: DashboardRuntimeContext) {
  const bleedingDays = ctx.history
    .filter((h) => h?.bleeding?.status && h.bleeding.status !== 'none')
    .map((h) => ({
      date: String(h.date || h.assessment_date),
      status: String(h.bleeding.status),
    }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const latest = bleedingDays[0]?.date || null;
  let daysAgo: number | null = null;
  let estimatedNext: string | null = null;
  if (latest) {
    const todayIso = ctx.overview.period.end_date;
    daysAgo = Math.max(
      0,
      Math.round(
        (new Date(`${todayIso}T00:00:00`).getTime() -
          new Date(`${latest}T00:00:00`).getTime()) /
          (1000 * 60 * 60 * 24)
      )
    );
    if (bleedingDays.length >= 2) {
      const nextD = new Date(`${latest}T00:00:00`);
      nextD.setDate(nextD.getDate() + 28);
      estimatedNext = formatLocalISO(nextD);
    }
  }
  return {
    bleedingDays,
    latestDate: latest,
    daysAgo,
    estimatedNext,
  };
}

export function getTrendMetrics(ctx: DashboardRuntimeContext, config: DashboardComponentConfig) {
  const code = config.symptom_code;
  if (code && ctx.overview.time_series[code]) {
    const pts = ctx.overview.time_series[code].filter((p) => p.intensity !== null);
    const row = ctx.overview.symptom_ranking.find((s) => s.code === code);
    const latest = pts.length > 0 ? pts[pts.length - 1].intensity : null;
    return {
      label: row?.name || code,
      latestValue: latest,
      maxScale: 4,
      average: row ? Number(row.avg_intensity_across_assessed.toFixed(1)) : null,
      delta: row ? Number(row.delta_avg_intensity.toFixed(1)) : null,
      direction: row?.direction || 'insufficient_data',
    };
  }
  const validBurden = ctx.overview.burden_series.filter((b) => b.burden !== null);
  const latest = validBurden.length > 0 ? validBurden[validBurden.length - 1].burden : null;
  return {
    label: 'Daily symptom score',
    latestValue: latest,
    maxScale: 24,
    average: ctx.overview.overall_summary.avg_daily_burden,
    delta: ctx.overview.overall_summary.burden_delta,
    direction: ctx.overview.overall_summary.direction,
  };
}

export interface WeekDayEntry {
  date: string;
  dayLabel: string;
  dateNum: string;
  status: 'complete' | 'incomplete' | 'missing' | 'future';
  burden: number | null;
  severityBand: 'mild' | 'moderate' | 'higher' | 'none';
  severityLabel: string;
  hasHotFlash: boolean;
  hasSleep: boolean;
  record: any | null;
}

function getBurdenBand(burden: number | null): { band: 'mild' | 'moderate' | 'higher' | 'none'; label: string } {
  if (burden === null || burden === undefined) return { band: 'none', label: 'Not recorded' };
  const ratio = burden / 24;
  if (ratio <= 0.34) return { band: 'mild', label: 'Mild' };
  if (ratio <= 0.67) return { band: 'moderate', label: 'Moderate' };
  return { band: 'higher', label: 'Higher' };
}

export function getMyWeekMetrics(ctx: DashboardRuntimeContext) {
  const endIso = ctx.overview.period.end_date;
  const endDate = new Date(`${endIso}T00:00:00Z`);
  const todayIso = getLocalTodayISO();

  const burdenByDate = new Map(
    (ctx.overview.burden_series || []).map((b) => [b.date, b])
  );
  const hfByDate = new Map(
    (ctx.overview.time_series['VM_HF'] || []).map((p) => [p.date, p.intensity])
  );
  const slByDate = new Map(
    (ctx.overview.time_series['SL_SQ'] || []).map((p) => [p.date, p.intensity])
  );
  const historyByDate = new Map(
    (ctx.history || []).map((h) => [String(h?.date || h?.assessment_date || '').slice(0, 10), h])
  );

  const days: WeekDayEntry[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(endDate);
    d.setUTCDate(endDate.getUTCDate() - offset);
    const iso = d.toISOString().slice(0, 10);
    const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const dateNum = String(d.getUTCDate());
    const bPoint = burdenByDate.get(iso);
    const rec = historyByDate.get(iso) || null;
    const isFuture = iso > todayIso;

    let status: WeekDayEntry['status'] = 'missing';
    if (isFuture) {
      status = 'future';
    } else if (bPoint?.status === 'complete' || (bPoint && bPoint.burden !== null)) {
      status = 'complete';
    } else if (bPoint?.status === 'incomplete' || rec) {
      status = 'incomplete';
    }

    const burden = bPoint?.burden ?? null;
    const { band, label } = getBurdenBand(burden);
    const hfVal = hfByDate.get(iso);
    const slVal = slByDate.get(iso);

    days.push({
      date: iso,
      dayLabel,
      dateNum,
      status,
      burden,
      severityBand: band,
      severityLabel: label,
      hasHotFlash: (typeof hfVal === 'number' && hfVal > 0) || (typeof rec?.hot_flashes === 'number' && rec.hot_flashes > 0),
      hasSleep: typeof slVal === 'number' && slVal > 0,
      record: rec,
    });
  }

  const loggedDays = days.filter((d) => d.status === 'complete' || d.status === 'incomplete');
  const bandCounts = { mild: 0, moderate: 0, higher: 0 };
  for (const d of loggedDays) {
    if (d.severityBand === 'mild') bandCounts.mild++;
    else if (d.severityBand === 'moderate') bandCounts.moderate++;
    else if (d.severityBand === 'higher') bandCounts.higher++;
  }

  let dominantLine: string | null = null;
  if (loggedDays.length >= 2) {
    const top = Object.entries(bandCounts).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] > 0) {
      dominantLine = `Your week was mostly ${top[0]}.`;
    }
  }

  return {
    days,
    loggedCount: loggedDays.length,
    totalDays: 7,
    dominantLine,
  };
}

export function getGoodDaysMetrics(ctx: DashboardRuntimeContext) {
  const series = (ctx.overview.burden_series || []).slice(-30);
  const historyByDate = new Map(
    (ctx.history || []).map((h) => [String(h?.date || h?.assessment_date || '').slice(0, 10), h])
  );

  // Ensure exactly 30 calendar positions ending at period.end_date
  const endDate = new Date(`${ctx.overview.period.end_date}T00:00:00Z`);
  const byDate = new Map(series.map((s) => [s.date, s]));
  const dots: Array<{
    date: string;
    burden: number | null;
    band: 'mild' | 'moderate' | 'higher' | 'none';
    label: string;
    record: any | null;
  }> = [];

  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(endDate);
    d.setUTCDate(endDate.getUTCDate() - offset);
    const iso = d.toISOString().slice(0, 10);
    const pt = byDate.get(iso);
    const burden = pt?.burden ?? null;
    const { band, label } = getBurdenBand(burden);
    dots.push({
      date: iso,
      burden,
      band,
      label,
      record: historyByDate.get(iso) || null,
    });
  }

  const loggedDots = dots.filter((d) => d.band !== 'none');
  const mildCount = loggedDots.filter((d) => d.band === 'mild').length;
  const moderateCount = loggedDots.filter((d) => d.band === 'moderate').length;
  const higherCount = loggedDots.filter((d) => d.band === 'higher').length;

  return {
    dots,
    loggedCount: loggedDots.length,
    mildCount,
    moderateCount,
    higherCount,
  };
}

export function getMyWinsMetrics(ctx: DashboardRuntimeContext) {
  const improving = ctx.overview.trend_buckets?.improving || [];
  const wins = improving.slice(0, 3).map((item) => {
    const deltaAbs = Math.abs(Number(item.delta_avg_intensity || 0));
    return {
      code: item.code,
      name: item.name,
      delta: Number(deltaAbs.toFixed(1)),
    };
  });
  return { wins };
}
