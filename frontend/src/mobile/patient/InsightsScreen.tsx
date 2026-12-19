import React, { useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, Check, FileText, Info, Pause, Sparkles, X } from 'lucide-react';
import type { NextActionItem, PatientOverviewResponse } from '../../types/patientOverview';
import { api } from '../../api/client';
import type { InsightStatus } from '../../utils/insightsStore';
import { TabPage } from '../TabPage';
import { PatientMoreButton } from '../PatientMobileShell';
import { useMobileChromeOptional } from '../MobileRoot';
import { SegmentedControl } from '../controls';
import { useIsMobile } from '../useIsMobile';
import {
  Banner,
  Bento,
  Button,
  Cell,
  Chip,
  DotProgress,
  EmptyStateRow,
  IconLabelButton,
  SectionTitle,
  resolveDataState,
  strings,
  type DataState,
} from '../kit';
import { EarlierDetail, PatternCard, PatternDetail, StepDetail, StepRow } from './InsightsPatterns';
import { TrendDetail, TrendList, TrendTile } from './InsightsTrends';
import { buildPatterns, buildSteps, collectTrends, type PatternEntry, type StepEntry, type TrendItem } from './insightsModel';
import { sentenceCase, shortDate } from './ui';

const S = strings.insights;
/** How many trend tiles sit on the screen; the rest are one tap away. */
const MAX_TILES = 6;

interface Detail {
  content: React.ReactNode;
}

/** The sentence behind the status chip, in plain words; the numbers are the engine's. */
const WhyTrend: React.FC<{ state: DataState; overview: PatientOverviewResponse | null }> = ({ state, overview }) => {
  if (state.kind === 'enough') {
    return (
      <div className="mc-kit-stack">
        <h3 className="mc-kit-title">{S.sheet.whyActive}</h3>
        <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{S.sheet.activeLine}</p>
      </div>
    );
  }
  if (state.kind === 'rebuilding') {
    const needed = Math.max(0, state.needed);
    return (
      <div className="mc-kit-stack">
        <h3 className="mc-kit-title">{S.sheet.whyPaused}</h3>
        <DotProgress done={state.done} needed={needed} summary={S.summary.paused(state.done, needed)} />
        <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{S.sheet.pausedLine}</p>
        <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{S.sheet.pausedMore(needed)}</p>
      </div>
    );
  }
  const required = overview?.canonical_symptom_score?.baseline_days_required;
  return (
    <div className="mc-kit-stack">
      <h3 className="mc-kit-title">{S.sheet.whyWaiting}</h3>
      <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{S.sheet.waitingLine}</p>
      {typeof required === 'number' ? <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{S.sheet.scoreAfter(required)}</p> : null}
    </div>
  );
};

const LoadingSkeleton: React.FC = () => (
  <div className="mc-kit-stack" aria-busy="true" aria-label={S.loading}>
    <div className="mc-mob-skeleton" style={{ height: 44, borderRadius: 999 }} />
    <div className="mc-kit-tiles">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="mc-mob-skeleton" style={{ height: 168, borderRadius: 20 }} />
      ))}
    </div>
    <div className="mc-mob-skeleton" style={{ height: 52, borderRadius: 16 }} />
  </div>
);

/**
 * The Insights tab: how the trend is doing, then the symptoms that are moving, then anything to
 * review. Each piece is a visual with a few words; the explanation is one tap away.
 */
export const InsightsScreen: React.FC<InsightsScreenProps> = (props) => {
  const {
    overview,
    isLoading,
    error,
    selectedDays,
    insightStates,
    dismissedAlertSig,
    onDrillDownTrend,
    onUpdateInsightStatus,
    onDiscuss,
    onOpenJourney,
    onOpenReports,
    onRefresh,
  } = props;
  const chrome = useMobileChromeOptional();
  const pushSheet = chrome?.pushSheet;
  const closeSheet = chrome?.closeSheet;
  const phone = useIsMobile();
  const [detail, setDetail] = useState<Detail | null>(null);

  const alertsProvided = props.alerts !== undefined;
  const appointments = props.appointments ?? [];
  const dataState = resolveDataState(overview);

  const patterns = useMemo(() => buildPatterns(props.alerts ?? [], insightStates), [props.alerts, insightStates]);
  const activePatterns = patterns.filter((entry) => entry.status === 'active');
  const earlierPatterns = patterns.filter((entry) => entry.status !== 'active');
  const steps = useMemo(() => buildSteps(overview?.next_actions, appointments, insightStates), [overview, appointments, insightStates]);
  const activeSteps = steps.filter((step) => step.status === 'active');
  const earlierSteps = steps.filter((step) => step.status !== 'active');
  const trends = useMemo(() => collectTrends(overview), [overview]);
  const shownTrends = trends.slice(0, MAX_TILES);

  /* ---- Details: a sheet on a phone, an inline panel on a wide screen ------------------------ */
  const closeDetail = () => (closeSheet ? closeSheet() : setDetail(null));
  const openDetail = (key: string, title: string, content: React.ReactNode) =>
    pushSheet ? pushSheet({ key, title, content }) : setDetail({ content });

  /* ---- Status --------------------------------------------------------------------------------- */
  const statusChip = (() => {
    if (dataState.kind === 'enough') return { tone: 'mild' as const, icon: Check, text: S.trendActive };
    if (dataState.kind === 'rebuilding') {
      return { tone: 'moderate' as const, icon: Pause, text: dataState.needed > 0 ? S.trendPaused(dataState.needed) : S.trendPausedPlain };
    }
    return { tone: 'neutral' as const, icon: Info, text: S.trendWaiting };
  })();
  const last = dataState.kind === 'rebuilding' ? dataState.last : null;
  const lastScore = last ? S.lastScore(Math.round(last.score * 10) / 10, last.tier, shortDate(last.date)) : null;

  /* ---- Actions on patterns and steps ----------------------------------------------------------- */
  const setPatternStatus = (entry: PatternEntry, status: InsightStatus) => {
    onUpdateInsightStatus(entry.id, status, entry.signature);
    if (status === 'done') {
      // Keep the server's "acknowledged by patient" in step with the local decision, as on desktop.
      const alertId = entry.alert?.id;
      const id = alertId === null || alertId === undefined ? '' : String(alertId);
      if (id && !id.startsWith('temp')) api.acknowledgeAlert(id).catch(() => {});
    }
    if (status === 'done' || status === 'dismissed') {
      chrome?.showToast(status === 'done' ? 'Moved to Earlier' : 'Pattern dismissed', {
        label: 'Undo',
        onClick: () => onUpdateInsightStatus(entry.id, 'active', entry.signature),
      });
    } else if (status === 'active') chrome?.showToast('Pattern restored');
  };
  const setStepStatus = (step: StepEntry, status: InsightStatus) => {
    onUpdateInsightStatus(step.id, status, step.signature);
    if (status === 'done' || status === 'snoozed') {
      chrome?.showToast(status === 'done' ? 'Step marked done' : 'We’ll remind you later', {
        label: 'Undo',
        onClick: () => onUpdateInsightStatus(step.id, 'active', step.signature),
      });
    } else if (status === 'active') chrome?.showToast('Step restored');
  };

  /* ---- Where a tap goes ------------------------------------------------------------------------ */
  const canOpenTarget = (act: NextActionItem): boolean => {
    const target = String(act.target || '');
    return target.startsWith('trend:') || Boolean(props.onTriggerAction) || target === 'chat' || target === 'report' || (target === 'checkin' && Boolean(props.onStartCheckIn));
  };
  const openTarget = (act: NextActionItem) => {
    const target = String(act.target || '');
    if (target.startsWith('trend:')) {
      const code = target.slice('trend:'.length);
      const trend = trends.find((item) => item.item.code === code);
      if (trend) return openTrend(trend);
      return onDrillDownTrend(code);
    }
    if (props.onTriggerAction) return props.onTriggerAction(target);
    if (target === 'chat') return onDiscuss();
    if (target === 'report') return onOpenReports();
    return props.onStartCheckIn?.();
  };

  const discuss = () => (closeSheet ? closeSheet(onDiscuss) : onDiscuss());

  const openWhyTrend = () => openDetail('why-trend', S.why, <WhyTrend state={dataState} overview={overview} />);
  const openTrend = (trend: TrendItem) => {
    // The portal keeps the selected symptom, as it does when a trend is opened on desktop.
    onDrillDownTrend(trend.item.code);
    openDetail(`trend:${trend.item.code}`, trend.item.name, <TrendDetail trend={trend} />);
  };
  const openAllTrends = () => {
    if (!overview) return;
    openDetail('trends', S.allTrends, <TrendList overview={overview} onOpen={openTrend} />);
  };
  const openPattern = (entry: PatternEntry) =>
    openDetail(
      `pattern:${entry.id}`,
      entry.copy.shortTitle,
      <PatternDetail entry={entry} onDiscuss={discuss} onStatus={(status) => setPatternStatus(entry, status)} onAfter={closeDetail} />
    );
  const openStep = (step: StepEntry) =>
    openDetail(
      `step:${step.id}`,
      S.sheet.stepDetail,
      <StepDetail step={step} onTrigger={() => openTarget(step.act)} canTrigger={canOpenTarget(step.act)} onStatus={(status) => setStepStatus(step, status)} onAfter={closeDetail} />
    );
  const openEarlier = () =>
    openDetail('earlier', S.earlier, <EarlierDetail patterns={earlierPatterns} steps={earlierSteps} onPatternStatus={setPatternStatus} onStepStatus={setStepStatus} />);

  const periodOptions = useMemo(() => {
    const allowed = [30, 60, 90];
    if (!allowed.includes(Number(selectedDays))) allowed.unshift(Number(selectedDays));
    return allowed.map((days) => ({ id: String(days), label: String(days) }));
  }, [selectedDays]);

  const nothingToReview = activePatterns.length === 0 && activeSteps.length === 0;
  const hasEarlier = earlierPatterns.length > 0 || earlierSteps.length > 0;
  const urgent = activePatterns.find((entry) => entry.urgent) ?? null;
  const otherPatterns = activePatterns.filter((entry) => entry !== urgent);

  const body = (
    <div className="mc-kit mc-mob-section" style={{ display: 'grid', gap: 12 }}>
      {isLoading && !overview ? (
        <LoadingSkeleton />
      ) : error && !overview ? (
        <div className="mc-kit-clear" role="alert">
          <AlertTriangle className="w-[20px] h-[20px]" aria-hidden="true" />
          <span className="flex-1">{S.couldNotLoad}</span>
          <Button variant="quiet" onClick={() => onRefresh()}>
            {S.tryAgain}
          </Button>
        </div>
      ) : overview ? (
        <Bento>
          <Cell span={12}>
            <div className="mc-kit-stack" style={{ gap: 8 }}>
              {props.onSelectDays ? (
                <SegmentedControl label={S.period} value={String(selectedDays)} onChange={(id) => props.onSelectDays?.(Number(id) as typeof selectedDays)} options={periodOptions} />
              ) : (
                <Chip tone="neutral">{`${selectedDays} ${S.period.toLowerCase()}`}</Chip>
              )}
              <div className="flex items-center gap-3 flex-wrap">
                <Chip tone={statusChip.tone} icon={statusChip.icon}>
                  {statusChip.text}
                </Chip>
                {dataState.kind === 'rebuilding' ? (
                  <DotProgress done={dataState.done} needed={Math.max(0, dataState.needed)} summary={S.summary.paused(dataState.done, Math.max(0, dataState.needed))} />
                ) : null}
                <IconLabelButton icon={Info} label={S.why} onClick={openWhyTrend} />
              </div>
              {lastScore ? <span className="mc-kit-secondary">{lastScore}</span> : null}
            </div>
          </Cell>

          <Cell span={12}>
            <SectionTitle action={trends.length > MAX_TILES ? <Button variant="quiet" onClick={openAllTrends}>{S.allTrends}</Button> : undefined}>{S.trends}</SectionTitle>
            {trends.length > 0 ? (
              <div className="mc-kit-tiles">
                {shownTrends.map((trend) => (
                  <TrendTile key={trend.item.code} trend={trend} onOpen={() => openTrend(trend)} />
                ))}
              </div>
            ) : (
              <EmptyStateRow icon={Sparkles}>{S.noTrends}</EmptyStateRow>
            )}
          </Cell>

          <Cell span={12}>
            {nothingToReview && !hasEarlier ? (
              alertsProvided ? (
                <EmptyStateRow icon={Check}>{S.allClear}</EmptyStateRow>
              ) : (
                <span className="mc-kit-secondary">{S.patternsUnavailable}</span>
              )
            ) : (
              <div className="mc-kit-stack" style={{ gap: 8 }}>
                <SectionTitle>{S.toReview}</SectionTitle>
                {urgent ? (
                  <div>
                    <Banner icon={AlertTriangle} tint="blush" title={sentenceCase(urgent.name)} onClick={() => openPattern(urgent)} />
                  </div>
                ) : null}
                {otherPatterns.map((entry) => (
                  <PatternCard key={entry.id} entry={entry} onWhy={() => openPattern(entry)} onDiscuss={discuss} onStatus={(status) => setPatternStatus(entry, status)} />
                ))}
                {activeSteps.length > 0 ? (
                  <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)]">
                    {activeSteps.map((step) => (
                      <StepRow key={step.id} step={step} onOpen={() => openTarget(step.act)} onWhy={() => openStep(step)} canTrigger={canOpenTarget(step.act)} />
                    ))}
                  </div>
                ) : null}
                {hasEarlier ? (
                  <Button variant="quiet" onClick={openEarlier}>
                    {S.earlier}
                  </Button>
                ) : null}
              </div>
            )}
          </Cell>

          <Cell span={12}>
            <div className="mc-kit-tiles">
              <Button block variant="quiet" icon={BookOpen} onClick={onOpenJourney}>
                {S.journey}
              </Button>
              <Button block variant="quiet" icon={FileText} onClick={onOpenReports}>
                {S.report}
              </Button>
            </div>
          </Cell>

          {!phone && detail ? (
            <Cell span={12}>
              <div className="mc-mob-card p-4" role="region" aria-label={S.why}>
                <div className="flex justify-end -mt-1 -mr-1 mb-1">
                  <IconLabelButton icon={X} label={S.sheet.close} onClick={() => setDetail(null)} />
                </div>
                {detail.content}
              </div>
            </Cell>
          ) : null}
        </Bento>
      ) : null}
    </div>
  );

  if (!phone) {
    // Desktop and tablet: the same pieces in a bento under a page heading.
    return (
      <div className="mc-kit" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <h1 className="font-serif text-[30px] font-medium leading-tight tracking-[-0.01em] text-[var(--text-primary)] m-0">{S.title}</h1>
        {body}
      </div>
    );
  }

  return (
    <TabPage title="Insights" largeTitle={S.title} onRefresh={onRefresh} right={<PatientMoreButton />}>
      {body}
    </TabPage>
  );
};

