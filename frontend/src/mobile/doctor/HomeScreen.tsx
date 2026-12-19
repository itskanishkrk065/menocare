import React, { useMemo } from 'react';
import { FlaskConical, ListChecks } from 'lucide-react';
import { TabPage } from '../TabPage';
import { IconCircle } from '../controls';
import { DoctorMoreButton } from './DoctorMobileShell';
import type { DoctorHomeScreenProps } from './contracts';
import {
  displayDoctorName,
  greetingFor,
  isCriticalAlert,
  longDate,
  nextAppointment,
  plural,
  sortAlerts,
  todayIso,
  todaysAppointments,
} from './format';
import { openPatientOverPanel } from './ui';
import { AttentionList } from './home/AttentionList';
import { ScheduleToday } from './home/ScheduleToday';
import { HomeSkeleton } from './home/HomeSkeleton';
import './mobile-doctor.css';

/**
 * Today, for a doctor: in the first ten seconds, how much needs attention, what it is, and what
 * the day holds. Everything comes from the portal; nothing is loaded here.
 */
export const HomeScreen: React.FC<DoctorHomeScreenProps> = ({
  doctorName,
  clinicName,
  overviewData,
  alerts,
  patients,
  appointments,
  isLoading,
  onSelectPatient,
  onAcknowledgeAlert,
  onNavigate,
  onOpenQueue,
  onRefresh,
}) => {
  const now = new Date();
  const dayIso = todayIso(now);
  const doctor = displayDoctorName(doctorName);
  const clinic = String(clinicName ?? '').trim();

  const openAlerts = useMemo(() => sortAlerts(alerts), [alerts]);
  const critical = useMemo(() => openAlerts.filter(isCriticalAlert).length, [openAlerts]);

  // One source for the number and the list: the overview's own list when it came, the day's
  // appointments otherwise.
  const todayList = useMemo(() => {
    if (Array.isArray(overviewData?.today_appointments)) {
      return overviewData.today_appointments.filter(
        (appt: any) => appt && String(appt.status ?? '').toLowerCase() !== 'cancelled'
      );
    }
    return todaysAppointments(appointments, dayIso);
  }, [overviewData, appointments, dayIso]);

  const panelSize = Number.isFinite(Number(overviewData?.total_patients)) ? Number(overviewData.total_patients) : patients.length;
  const upcoming = useMemo(() => nextAppointment(appointments, dayIso), [appointments, dayIso]);

  // A record is a page over the Patients tab, so the panel is shown before it.
  const openPatient = (patientId: string) => openPatientOverPanel(patientId, onNavigate, onSelectPatient);

  const stats = [
    {
      label: 'To review',
      value: openAlerts.length,
      line: `${plural(openAlerts.length, 'observation')} waiting for review. Opens the queue`,
      onPress: onOpenQueue,
    },
    {
      label: 'Critical',
      value: critical,
      line: `${plural(critical, 'critical observation')}. Opens the queue`,
      onPress: onOpenQueue,
    },
    {
      label: 'Patients',
      value: panelSize,
      line: `${plural(panelSize, 'patient')} in the panel`,
      onPress: () => onNavigate('patients'),
    },
    {
      label: 'Visits today',
      value: todayList.length,
      line: `${plural(todayList.length, 'visit')} today. Opens the schedule`,
      onPress: () => onNavigate('consultations'),
    },
  ];

  const greeting = greetingFor(now.getHours());

  return (
    <TabPage
      title="Today"
      largeTitle={
        doctor ? (
          <>
            {greeting},
            <br />
            {doctor}
          </>
        ) : (
          greeting
        )
      }
      subtitle={[longDate(now), clinic].filter(Boolean).join(' · ')}
      onRefresh={onRefresh}
      right={<DoctorMoreButton />}
    >
      {isLoading && !overviewData ? (
        <div className="mc-mob-section">
          <HomeSkeleton />
        </div>
      ) : (
        <div className="mc-mob-section space-y-6">
          <div className="mc-dr-stats">
            {stats.map((stat) => (
              <button
                key={stat.label}
                type="button"
                className="mc-dr-stat"
                onClick={stat.onPress}
                aria-label={`${stat.label}: ${stat.value}. ${stat.line}`}
              >
                <span className="mc-dr-stat__value">{stat.value}</span>
                <span className="mc-dr-stat__label">{stat.label}</span>
              </button>
            ))}
          </div>

          <AttentionList
            alerts={openAlerts}
            patients={patients}
            onOpenPatient={openPatient}
            onAcknowledge={onAcknowledgeAlert}
            onSeeAll={onOpenQueue}
          />

          <ScheduleToday
            appointments={todayList}
            next={upcoming}
            onOpenPatient={openPatient}
            onOpenSchedule={() => onNavigate('consultations')}
          />

          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="mc-mob-card mc-mob-card--tap mc-dr-door" onClick={() => onNavigate('diagnostics')}>
              <IconCircle icon={FlaskConical} tone="powder" />
              <span className="mc-dr-door__body">
                <span className="mc-dr-door__title">Labs</span>
                <span className="mc-dr-door__sub">Reports, biomarkers and references</span>
              </span>
            </button>
            <button type="button" className="mc-mob-card mc-mob-card--tap mc-dr-door" onClick={onOpenQueue}>
              <IconCircle icon={ListChecks} tone="sage" />
              <span className="mc-dr-door__body">
                <span className="mc-dr-door__title">Queue</span>
                <span className="mc-dr-door__sub">{critical > 0 ? `${critical} critical` : 'Nobody critical'}</span>
              </span>
            </button>
          </div>

          <p className="mc-dr-hint">Screening observations support clinician triage and do not constitute an automated diagnosis.</p>
        </div>
      )}
    </TabPage>
  );
};
