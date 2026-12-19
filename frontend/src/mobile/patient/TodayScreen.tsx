import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  MessageSquare,
  Minus,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
import type { PatientOverviewResponse } from '../../types/patientOverview';
import { PatientScreeningNote } from '../../components/shared/clinical/PatientScreeningNote';
import { SymptomOutlookCard } from '../../components/shared/clinical/SymptomOutlookCard';
import { MonogramAvatar } from '../../components/shared/studio/StudioPrimitives';
import { TabPage } from '../TabPage';
import { PatientMoreButton } from '../PatientMobileShell';
import { useMobileChromeOptional } from '../MobileRoot';
import {
  Banner,
  Bento,
  Button,
  Cell,
  Chip,
  DayStrip,
  DotProgress,
  EmptyStateRow,
  HeroCard,
  IconLabelButton,
  Ring,
  ScoreGauge,
  SectionTitle,
  StatTile,
  SymptomBar,
  changeOf,
  isHigher,
  levelOf,
  levelWord,
  resolveDataState,
  strings,
  type Level,
  type Tint,
} from '../kit';
import { ListRow, Pressable, useHaptics } from '../controls';
import { useIsMobile } from '../useIsMobile';
export { humanize, longDate, relativeDay, Rise } from './shared';

const T = strings.today;
const TINT_OF_LEVEL: Record<Level, Tint> = { mild: 'sage', moderate: 'sand', higher: 'blush' };
const PRIVATE_KEY = 'menocare_mobile_private';

/** The engine's minimum before a symptom is ranked: three days assessed in the period. */
const MIN_ASSESSED_DAYS = 3;

function readPrivateMode(): boolean {
  try {
    return window.sessionStorage.getItem(PRIVATE_KEY) === '1';
  } catch {
    return false;
  }
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${iso}T00:00:00`));

export interface TodayScreenProps {
  greetingHeadline: string;
  displayName: string;
  overview: PatientOverviewResponse | null;
  isLoading: boolean;
  error: string | null;
  streakDays: number;
  todayStatus: 'completed' | 'incomplete' | 'not_started';
  medications: any[];
  onMedicationsChanged: () => void;
  nextAppointment: any | null;
  doctorName: string | null;
  messages: any[];
  alerts: any[];
  onOpenCheckIn: () => void;
  /** Logs one hot flash, the quick log the portal already has. */
  onQuickLogHotFlash?: () => void;
  onNextAction: (target: string) => void;
  onNavigate: (tab: string) => void;
  onOpenChat: () => void;
  onRefresh: () => Promise<unknown> | unknown;
}

/* ---------------------------------------------------------------------------------------------- */
/* The hero: how she is doing, in one visual                                                       */
/* ---------------------------------------------------------------------------------------------- */

const EnoughHero: React.FC<{
  overview: PatientOverviewResponse;
  state: Extract<ReturnType<typeof resolveDataState>, { kind: 'enough' }>;
  onOpen: () => void;
}> = ({ state, onOpen }) => {
  const word = levelWord(state.tier) || (state.level === 'higher' ? 'Higher' : state.level === 'moderate' ? 'Moderate' : 'Mild');
  const change = changeOf(state);
  const headline = isHigher(state)
    ? T.higherLately
    : state.direction === 'improving' && change?.direction === 'down'
    ? T.lastMonth.lower
    : state.direction === 'stable'
    ? T.lastMonth.same
    : '';
  const summary = T.summary.score(state.score, state.max, word, change ? change.text : null);
  return (
    <HeroCard tint={TINT_OF_LEVEL[state.level]} onClick={onOpen} label={`${summary}. ${headline}`}>
      <ScoreGauge score={state.score} max={state.max} level={state.level} summary={summary} />
      <div className="flex items-center justify-center gap-2 flex-wrap">
        <Chip tone={state.level}>{word}</Chip>
        {change ? (
          <Chip tone="neutral" icon={change.direction === 'down' ? ArrowDownRight : change.direction === 'up' ? ArrowUpRight : Minus}>
            {change.text}
          </Chip>
        ) : null}
      </div>
      {headline ? <span className="mc-kit-line">{headline}</span> : null}
    </HeroCard>
  );
};

const RebuildingHero: React.FC<{
  state: Extract<ReturnType<typeof resolveDataState>, { kind: 'rebuilding' }>;
  onOpenCheckIn: () => void;
}> = ({ state, onOpenCheckIn }) => {
  const needed = state.needed > 0 ? state.needed : 0;
  return (
    <HeroCard tint="sage" label={`${T.rebuildTitle}. ${T.moreCheckIns(needed)}`}>
      <DotProgress done={state.done} needed={needed} summary={T.summary.rebuilding(state.done, needed)} />
      <h2 className="mc-kit-title">{T.rebuildTitle}</h2>
      <span className="mc-kit-line">{T.moreCheckIns(needed)}</span>
      {state.last ? (
        <span className="mc-kit-secondary">
          {T.lastScore(Math.round(state.last.score * 10) / 10, levelWord(state.last.tier), state.last.date.slice(5).replace('-', '/'))}
        </span>
      ) : null}
      <Button variant="secondary" block onClick={onOpenCheckIn} icon={Check}>
        {T.checkIn}
      </Button>
    </HeroCard>
  );
};

const WelcomeHero: React.FC<{ onOpenCheckIn: () => void }> = ({ onOpenCheckIn }) => (
  <HeroCard tint="sage" label={`${T.welcome}. ${T.firstCheckIn}`}>
    <ScoreGauge summary={`${T.welcome}. ${T.firstCheckIn}`} size={150} />
    <h2 className="mc-kit-title">{T.welcome}</h2>
    <span className="mc-kit-line">{T.firstCheckIn}</span>
    <Button variant="secondary" block onClick={onOpenCheckIn} icon={Check}>
      {T.checkIn}
    </Button>
  </HeroCard>
);

/* ---------------------------------------------------------------------------------------------- */
/* Medications: a tile, and the sheet that lists them                                              */
/* ---------------------------------------------------------------------------------------------- */

const MedicationRows: React.FC<{ medications: any[]; onChange: () => void }> = ({ medications, onChange }) => {
  const chrome = useMobileChromeOptional();
  const showToast = (message: string) => chrome?.showToast(message);
  const vibrate = useHaptics();
  const [flips, setFlips] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setFlips((current) => {
      const next: Record<string, boolean> = {};
      for (const [id, value] of Object.entries(current)) {
        const med = medications.find((item) => String(item.id) === id);
        if (med && Boolean(med.taken_today) !== value) next[id] = value;
      }
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [medications]);

  const toggle = async (med: any) => {
    const id = String(med.id);
    if (busy) return;
    const nextValue = !(flips[id] ?? Boolean(med.taken_today));
    vibrate(nextValue ? 'success' : 'light');
    setFlips((current) => ({ ...current, [id]: nextValue }));
    setBusy(id);
    try {
      await api.toggleMedication(id);
      onChange();
    } catch {
      setFlips((current) => {
        const rest = { ...current };
        delete rest[id];
        return rest;
      });
      vibrate('warning');
      showToast('Could not save that dose. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      {medications.map((med) => {
        const taken = flips[String(med.id)] ?? Boolean(med.taken_today);
        return (
          <ListRow
            key={med.id}
            leading={
              <span
                className="inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0"
                style={{ background: taken ? 'var(--mc-kit-teal-deep)' : 'var(--surface-secondary, #eff2f0)', color: taken ? '#fff' : 'var(--text-secondary)' }}
                aria-hidden="true"
              >
                <Check className="w-[18px] h-[18px]" strokeWidth={3} />
              </span>
            }
            title={med.name}
            subtitle={[med.dosage, med.frequency].filter(Boolean).join(' · ').replace(/_/g, ' ')}
            trailing={taken ? <Chip tone="mild">Taken</Chip> : <Chip>Take</Chip>}
            onClick={() => toggle(med)}
          />
        );
      })}
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Today                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

export const TodayScreen: React.FC<TodayScreenProps> = ({
  greetingHeadline,
  overview,
  isLoading,
  error,
  todayStatus,
  medications,
  onMedicationsChanged,
  doctorName,
  messages,
  alerts,
  onOpenCheckIn,
  onQuickLogHotFlash,
  onNextAction,
  onNavigate,
  onOpenChat,
  onRefresh,
}) => {
  const chrome = useMobileChromeOptional();
  const { pushSheet, closeSheet } = { pushSheet: chrome?.pushSheet, closeSheet: chrome?.closeSheet };
  const phone = useIsMobile();
  const [privateMode, setPrivateMode] = useState<boolean>(readPrivateMode);
  const vibrate = useHaptics();

  const todayIso = overview?.period.end_date ?? new Date().toISOString().slice(0, 10);
  const dataState = resolveDataState(overview);
  const checkedIn = todayStatus === 'completed';

  const activeMeds = useMemo(() => (medications || []).filter((med) => med && med.is_active !== false), [medications]);
  const takenCount = activeMeds.filter((med) => med.taken_today).length;
  const unread = useMemo(() => (messages || []).filter((m) => m && !m.is_read && m.sender_role !== 'patient').length, [messages]);

  const openAlerts = useMemo(() => (alerts || []).filter((a) => a && !a.is_acknowledged_by_patient), [alerts]);
  const urgentAlert = useMemo(
    () => openAlerts.find((a) => ['emergency', 'urgent'].includes(String(a.severity_level || '').toLowerCase()) || String(a.trigger_type || '').toLowerCase() === 'red_flag') || null,
    [openAlerts]
  );
  const otherAlerts = useMemo(() => openAlerts.filter((a) => a !== urgentAlert).slice(0, 2), [openAlerts, urgentAlert]);

  const topSymptoms = useMemo(
    () =>
      (overview?.symptom_ranking ?? [])
        .filter((s) => s.assessed_days >= MIN_ASSESSED_DAYS)
        .sort((a, b) => b.avg_intensity_across_assessed - a.avg_intensity_across_assessed)
        .slice(0, 3),
    [overview]
  );

  const cycle = overview?.cycle_prediction?.is_applicable ? overview.cycle_prediction : null;
  const cycleDays = typeof cycle?.days_until_predicted_start === 'number' ? cycle.days_until_predicted_start : null;
  const cycleProgress =
    cycleDays !== null && cycle && typeof cycle.estimated_cycle_length_days === 'number' && cycle.estimated_cycle_length_days > 0
      ? Math.max(0, Math.min(1, 1 - cycleDays / cycle.estimated_cycle_length_days))
      : null;

  const week = useMemo(() => {
    const series = overview?.burden_series ?? [];
    const byDate = new Map(series.map((p) => [p.date, p]));
    const out: { date: string; value: number | null }[] = [];
    const start = new Date(`${todayIso}T00:00:00`);
    start.setDate(start.getDate() - 6);
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const point = byDate.get(iso);
      out.push({ date: iso, value: point && point.status === 'complete' && typeof point.burden === 'number' ? point.burden : null });
    }
    return out;
  }, [overview, todayIso]);
  const weekLogged = week.filter((d) => d.value !== null).length;

  const suggested = useMemo(
    () => (overview?.next_actions ?? []).find((a) => a && a.priority === 'high' && !['checkin', 'medications'].includes(a.target)) || null,
    [overview]
  );

  const togglePrivacy = () => {
    vibrate('light');
    setPrivateMode((current) => {
      const next = !current;
      try {
        window.sessionStorage.setItem(PRIVATE_KEY, next ? '1' : '0');
      } catch {
        /* lasts for this screen only */
      }
      return next;
    });
  };

  // Away from the phone frame there are no sheets: the full pages open instead.
  const openUrgent = (alert: any) =>
    !pushSheet || !closeSheet
      ? onNavigate('insights')
      : pushSheet({
      key: `alert-${alert.id}`,
      title: alert.condition_name || 'Needs a look',
      content: (
        <div className="space-y-3">
          {alert.description ? <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{alert.description}</p> : null}
          {alert.recommended_action ? (
            <div className="mc-mob-card p-4" style={{ background: 'var(--mc-kit-blush-fill)', borderColor: 'transparent' }}>
              <div className="text-[13px] font-bold text-[var(--mc-kit-blush-ink)]">What to do</div>
              <p className="text-[15px] leading-relaxed m-0 mt-1">{alert.recommended_action}</p>
            </div>
          ) : null}
          <Button block variant="secondary" onClick={() => closeSheet(onOpenChat)} icon={MessageSquare}>
            {T.messageDoctor}
          </Button>
        </div>
      ),
    });

  const openMedications = () =>
    !pushSheet || !closeSheet
      ? onNavigate('medications')
      : pushSheet({
      key: 'medications',
      title: T.medications,
      content: (
        <div>
          <MedicationRows medications={activeMeds} onChange={onMedicationsChanged} />
          <Button block variant="quiet" onClick={() => closeSheet(() => onNavigate('medications'))} className="mt-2">
            View all
          </Button>
        </div>
      ),
    });

  const action = (() => {
    if (dataState.kind !== 'enough') return null;
    if (checkedIn) {
      return (
        <div className="flex items-center gap-2">
          <Chip tone="mild" icon={Check}>
            {T.doneToday}
          </Chip>
          {onQuickLogHotFlash ? (
            <Pressable type="button" className="mc-kit-btn mc-kit-btn--quiet" onClick={onQuickLogHotFlash} haptic="medium">
              <Flame className="w-[18px] h-[18px]" aria-hidden="true" strokeWidth={2.4} />
              {T.quickLog}
            </Pressable>
          ) : null}
        </div>
      );
    }
    if (isHigher(dataState)) {
      return (
        <div className="grid grid-cols-2 gap-2">
          <Button block onClick={onOpenCheckIn}>
            {T.checkIn}
          </Button>
          <Button block variant="secondary" onClick={onOpenChat} icon={MessageSquare}>
            {T.messageDoctor}
          </Button>
        </div>
      );
    }
    return (
      <Button block onClick={onOpenCheckIn}>
        {T.checkIn}
      </Button>
    );
  })();

  const hero = (() => {
    if (dataState.kind === 'enough') return <EnoughHero overview={overview as PatientOverviewResponse} state={dataState} onOpen={() => onNavigate('insights')} />;
    if (dataState.kind === 'rebuilding') return <RebuildingHero state={dataState} onOpenCheckIn={onOpenCheckIn} />;
    if (overview) return <WelcomeHero onOpenCheckIn={onOpenCheckIn} />;
    return null;
  })();

  const privacyControl = (
    <IconLabelButton
      icon={privateMode ? EyeOff : Eye}
      label={privateMode ? T.show : T.hide}
      onClick={togglePrivacy}
      active={privateMode}
      pressed={privateMode}
    />
  );

  const body = (
      <div className={`mc-kit mc-mob-section ${privateMode ? 'mc-mob-privacy' : ''}`} style={{ display: 'grid', gap: 12 }}>
        {isLoading && !overview ? (
          <div className="mc-kit-stack" aria-busy="true" aria-label="Loading your day">
            <SkeletonHero />
            <div className="mc-kit-tiles">
              <div className="mc-mob-skeleton" style={{ height: 128, borderRadius: 20 }} />
              <div className="mc-mob-skeleton" style={{ height: 128, borderRadius: 20 }} />
            </div>
            <div className="mc-mob-skeleton" style={{ height: 92, borderRadius: 20 }} />
          </div>
        ) : error && !overview ? (
          <div className="mc-kit-clear" role="alert">
            <AlertTriangle className="w-[20px] h-[20px]" aria-hidden="true" />
            <span className="flex-1">We couldn't load your day</span>
            <Button variant="quiet" onClick={() => onRefresh()}>
              Try again
            </Button>
          </div>
        ) : overview ? (
          <Bento>
            {urgentAlert ? (
              <Cell span={12}>
                <Banner
                  icon={AlertTriangle}
                  tint="blush"
                  title={(urgentAlert.condition_name || 'Needs a look').replace(/\s*\(.*?\)\s*/g, ' ').trim().split(/\s+/).slice(0, 5).join(' ')}
                  onClick={() => openUrgent(urgentAlert)}
                />
              </Cell>
            ) : null}

            <Cell span={5}>
              {hero}
              {action}
            </Cell>

            <Cell span={7}>
              {dataState.kind === 'enough' ? (
                <div>
                  <SectionTitle>{T.topSymptoms}</SectionTitle>
                  {topSymptoms.length > 0 ? (
                    <div className="mc-mob-card px-2 py-1">
                      {topSymptoms.map((symptom) => (
                        <SymptomBar
                          key={symptom.code}
                          name={symptom.name}
                          value={symptom.avg_intensity_across_assessed}
                          group={symptom.group}
                          direction={symptom.direction}
                          onClick={() => onNextAction(`trend:${symptom.code}`)}
                          summary={`${symptom.name}: ${Math.round(symptom.avg_intensity_across_assessed * 10) / 10} of 4 on average, ${symptom.severity_label.toLowerCase()}`}
                        />
                      ))}
                    </div>
                  ) : (
                    <EmptyStateRow icon={Sparkles}>{T.symptomsPending}</EmptyStateRow>
                  )}
                </div>
              ) : null}

              {activeMeds.length > 0 || cycleDays !== null ? (
                <div className="mc-kit-tiles">
                  {activeMeds.length > 0 ? (
                    <StatTile
                      tint="teal"
                      label={T.medications}
                      summary={`${T.medications}: ${takenCount} of ${activeMeds.length} taken today`}
                      onClick={openMedications}
                    >
                      <div className="flex items-center gap-3">
                        <Ring value={takenCount / activeMeds.length} size={56} stroke={7} color="var(--mc-kit-teal-deep)" label="">
                          <span className="mc-mob-private font-serif text-[16px] font-medium leading-none">{takenCount}/{activeMeds.length}</span>
                        </Ring>
                        <div>
                          <div className="mc-kit-tile__value mc-mob-private">
                            {takenCount} <span className="mc-kit-tile__unit">{T.of} {activeMeds.length}</span>
                          </div>
                          <div className="mc-kit-tile__note">{takenCount === activeMeds.length ? T.allTaken : 'to take'}</div>
                        </div>
                      </div>
                    </StatTile>
                  ) : null}
                  {cycleDays !== null && cycle ? (
                    <StatTile
                      tint="rose"
                      label={T.nextPeriod}
                      summary={`${T.nextPeriod} in ${cycleDays} days, estimated`}
                      onClick={() => onNavigate('calendar')}
                    >
                      <div className="flex items-center gap-3">
                        {cycleProgress !== null ? (
                          <Ring value={cycleProgress} size={56} stroke={7} color="var(--mc-kit-rose-deep)" label="">
                            <CalendarDays className="w-[18px] h-[18px]" aria-hidden="true" style={{ color: 'var(--mc-kit-rose-ink)' }} />
                          </Ring>
                        ) : null}
                        <div>
                          <div className="mc-kit-tile__value">
                            <span className="mc-mob-private">{cycleDays}</span> <span className="mc-kit-tile__unit">{T.days}</span>
                          </div>
                          <div className="mc-kit-tile__note">{T.estimated}</div>
                        </div>
                      </div>
                    </StatTile>
                  ) : null}
                </div>
              ) : null}

              <div>
                <SectionTitle>{T.thisWeek}</SectionTitle>
                <div className="mc-mob-card px-3 py-3">
                  <DayStrip points={week} summary={T.summary.week(weekLogged, week.length)} />
                </div>
              </div>

              <button type="button" className="mc-kit-row" onClick={onOpenChat} aria-label={`${doctorName || 'Care team'}: ${unread > 0 ? T.unread(unread) : T.noUnread}`}>
                <MonogramAvatar name={doctorName || 'Care team'} size="sm" />
                <span className="mc-kit-row__text">
                  <span className="mc-kit-row__title">{doctorName || 'Your care team'}</span>
                  <span className="mc-kit-row__sub">{unread > 0 ? T.unread(unread) : T.noUnread}</span>
                </span>
                <MessageSquare className="w-[20px] h-[20px] text-[var(--text-secondary)]" aria-hidden="true" />
                {unread > 0 ? <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--mc-kit-sand-deep)' }} aria-hidden="true" /> : <ChevronRight className="w-[18px] h-[18px] text-[var(--text-muted)]" aria-hidden="true" />}
              </button>
            </Cell>

            {suggested ? (
              <Cell span={12}>
                <Banner icon={Sparkles} tint="sand" title={String(suggested.title).split(/\s+/).slice(0, 6).join(' ')} onClick={() => onNextAction(suggested.target)} />
              </Cell>
            ) : null}

            {otherAlerts.length > 0 ? (
              <Cell span={12}>
                <SectionTitle>{T.needsAttention}</SectionTitle>
                <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)]">
                  {otherAlerts.map((alert) => (
                    <ListRow
                      key={alert.id}
                      leading={
                        <span className="inline-flex items-center justify-center w-10 h-10 rounded-full shrink-0" style={{ background: 'var(--mc-kit-sand-fill)', color: 'var(--mc-kit-sand-ink)' }} aria-hidden="true">
                          <AlertTriangle className="w-[18px] h-[18px]" />
                        </span>
                      }
                      title={alert.condition_name || 'Needs a look'}
                      subtitle={T.seeDetails}
                      chevron
                      onClick={() => openUrgent(alert)}
                    />
                  ))}
                </div>
              </Cell>
            ) : null}

            <Cell span={12}>
              <div className="space-y-3">
                <PatientScreeningNote />
                <SymptomOutlookCard />
              </div>
            </Cell>
          </Bento>
        ) : null}
      </div>
  );

  if (!phone) {
    // Desktop and tablet: the same pieces in a two-column bento under a page heading.
    return (
      <div className="mc-kit" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <div className="mc-kit-bento text-left" style={{ rowGap: 0 }}>
          <div className="mc-kit-span-7 text-left">
            <h1 className="font-serif text-[30px] font-medium leading-tight tracking-[-0.01em] text-[var(--text-primary)] m-0">{greetingHeadline}</h1>
            <p className="text-[14px] text-[var(--text-secondary)] m-0 mt-1">{shortDate(todayIso)}</p>
          </div>
          <div className="mc-kit-span-5 flex justify-end">{privacyControl}</div>
        </div>
        {body}
      </div>
    );
  }

  return (
    <TabPage
      title="Today"
      largeTitle={greetingHeadline}
      subtitle={shortDate(todayIso)}
      onRefresh={onRefresh}
      right={
        <>
          {privacyControl}
          <PatientMoreButton />
        </>
      }
    >
      {body}
    </TabPage>
  );
};

const SkeletonHero: React.FC = () => (
  <div className="mc-mob-skeleton" style={{ height: 216, borderRadius: 20 }} aria-hidden="true" />
);
