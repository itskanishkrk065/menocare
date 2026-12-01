/**
 * Pure deterministic metric selectors shared identically by both Chart (Visual)
 * and Summary views of every dashboard component.
 */
import type { DashboardRuntimeContext, DashboardComponentConfig } from './types';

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
  const answered = doneToday ? 7 : ctx.todayStatus === 'incomplete' ? 4 : 0;
  return {
    doneToday,
    answered,
    total: 7,
    remaining: 7 - answered,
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
      estimatedNext = nextD.toISOString().slice(0, 10);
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
