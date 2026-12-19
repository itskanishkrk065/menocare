import React, { useMemo, useState } from 'react';
import { CheckCircle2, Inbox } from 'lucide-react';
import { TabPage } from '../TabPage';
import { EmptyState, useHaptics } from '../controls';
import { useMobileChrome } from '../MobileRoot';
import { DoctorMoreButton } from './DoctorMobileShell';
import type { DoctorQueueScreenProps } from './contracts';
import {
  FALLBACK_PATIENT_NAME,
  buildNameMap,
  groupQueue,
  hasEmergencyRedFlag,
  plural,
  tierKeyOf,
  tierLabel,
  waitingCount,
  type QueueItem,
  type QueueTier,
} from './format';
import { openPatientOverPanel } from './ui';
import { QueueRow } from './queue/QueueRow';
import { TierGroup } from './queue/TierGroup';
import { QueueItemSheet } from './queue/QueueItemSheet';
import { ReopenSheet, ResolveSheet, TierSheet } from './queue/QueueActionSheets';
import { queueActions, useTriageQueue } from './queue/useTriageQueue';
import { QueueError, QueueSkeleton } from './queue/QueueStates';
import './mobile-doctor.css';

/**
 * The triage queue: who to see first, and why now. The queue is the one thing a phone screen
 * loads itself; tier changes and resolutions are made here too, each after a confirmation.
 */
export const QueueScreen: React.FC<DoctorQueueScreenProps> = ({ refreshKey, patients, onSelectPatient, onNavigate }) => {
  const { pushSheet, showToast } = useMobileChrome();
  const vibrate = useHaptics();
  const queue = useTriageQueue(refreshKey);
  const names = useMemo(() => buildNameMap(patients), [patients]);
  const groups = useMemo(() => groupQueue(queue.items), [queue.items]);
  const waiting = useMemo(() => waitingCount(queue.items), [queue.items]);
  const urgentWaiting = groups[0]?.waiting ?? 0;

  // Tiers the doctor opened or folded stay that way across reloads.
  const [toggles, setToggles] = useState<Record<string, boolean>>({});
  // Urgent is open to start, or the most severe tier that has anyone in it; the rest wait folded.
  const firstWithItems = groups.find((group) => group.items.length > 0)?.key ?? null;
  const isOpen = (key: string) => toggles[key] ?? key === firstWithItems;
  const toggle = (key: string) => {
    const next = !isOpen(key);
    vibrate('light');
    setToggles((current) => ({ ...current, [key]: next }));
  };

  const taskIdOf = (item: QueueItem) => String(item.task_id ?? '');
  const nameOf = (item: QueueItem) =>
    names[String(item.patient_id ?? '')] || String(item.patient_name ?? '').trim() || FALLBACK_PATIENT_NAME;

  // Without `onNavigate` (not yet passed by the portal) a record opens only when the Patients tab
  // is the one underneath the queue; with it, the panel is shown first from any tab.
  const openPatient = (item: QueueItem) => {
    const patientId = String(item.patient_id ?? '');
    if (patientId) openPatientOverPanel(patientId, onNavigate, onSelectPatient);
  };

  /** The queue answers every load from its own rules. If it kept something other than what was asked, say so. */
  const settle = async (taskId: string, asked: Partial<QueueItem>, name: string) => {
    const fresh = await queue.reload(true);
    const server = fresh?.find((item) => item.task_id === taskId);
    if (!server) return;
    const sameStatus = !asked.status || server.status === asked.status;
    const sameTier = !asked.priority_tier || tierKeyOf(server.priority_tier) === tierKeyOf(asked.priority_tier);
    if (sameStatus && sameTier) return;
    queue.patch(taskId, server);
    // An emergency red flag is the queue's usual reason; without one on the task, no reason is guessed.
    const because = hasEmergencyRedFlag(server) ? ': a red flag is still unreviewed' : '';
    showToast(`The queue kept ${name} as ${tierLabel(server.priority_tier)}${because}.`, undefined, 6500);
  };

  const afterResolve = (item: QueueItem, previousStatus: string) => {
    const taskId = taskIdOf(item);
    const name = nameOf(item);
    vibrate('success');
    queue.patch(taskId, { status: 'resolved' });
    showToast(
      `Resolved: ${name}`,
      {
        label: 'Undo',
        onClick: () => void undoResolve(taskId, previousStatus, name),
      },
      6500
    );
    void settle(taskId, { status: 'resolved' }, name);
  };

  const undoResolve = async (taskId: string, previousStatus: string, name: string) => {
    try {
      await queueActions.setStatus(taskId, previousStatus);
      queue.patch(taskId, { status: previousStatus });
      showToast(`Back in the queue: ${name}`);
    } catch (err: any) {
      vibrate('warning');
      showToast(err?.message || 'Could not undo that. Pull down to refresh the queue.', undefined, 6500);
    }
  };

  const afterTierChange = (item: QueueItem, tier: QueueTier, note: string) => {
    const taskId = taskIdOf(item);
    const name = nameOf(item);
    vibrate('success');
    queue.patch(taskId, { priority_tier: tier, override_tier: tier, override_notes: note });
    showToast(`${name} moved to ${tierLabel(tier)}`);
    void settle(taskId, { priority_tier: tier }, name);
  };

  const openItem = (item: QueueItem) =>
    pushSheet({
      key: `queue-item:${taskIdOf(item)}`,
      title: nameOf(item),
      content: (
        <QueueItemSheet
          item={item}
          name={nameOf(item)}
          onChangeTier={() => openTier(item)}
          onResolve={() => openResolve(item)}
          onReopen={() => openReopen(item)}
          onOpenPatient={() => openPatient(item)}
        />
      ),
    });

  const openResolve = (item: QueueItem) =>
    pushSheet({
      key: `queue-resolve:${taskIdOf(item)}`,
      title: 'Resolve task?',
      content: <ResolveSheet item={item} name={nameOf(item)} onResolved={(previousStatus) => afterResolve(item, previousStatus)} />,
    });

  const openReopen = (item: QueueItem) =>
    pushSheet({
      key: `queue-reopen:${taskIdOf(item)}`,
      title: 'Reopen task?',
      content: (
        <ReopenSheet
          item={item}
          name={nameOf(item)}
          onReopened={() => {
            vibrate('success');
            queue.patch(taskIdOf(item), { status: 'pending' });
            showToast(`Back in the queue: ${nameOf(item)}`);
            void queue.reload(true);
          }}
        />
      ),
    });

  const openTier = (item: QueueItem) =>
    pushSheet({
      key: `queue-tier:${taskIdOf(item)}`,
      title: 'Change tier',
      content: <TierSheet item={item} name={nameOf(item)} onChanged={(tier, note) => afterTierChange(item, tier, note)} />,
    });

  const subtitle =
    queue.state === 'loading'
      ? 'Loading the triage queue'
      : queue.state === 'error'
        ? 'Triage queue'
        : queue.items.length === 0
          ? 'Triage queue'
          : waiting === 0
            ? `All ${queue.items.length} resolved`
            : `${plural(waiting, 'task')} waiting${urgentWaiting > 0 ? ` · ${urgentWaiting} urgent` : ''}`;
  // An empty queue already says so in its empty state; the subtitle stays plain.

  return (
    <TabPage
      title="Queue"
      largeTitle="Queue"
      subtitle={subtitle}
      onRefresh={() => queue.reload(true)}
      right={<DoctorMoreButton />}
    >
      <div className="mc-mob-section space-y-3">
        {queue.state === 'loading' ? <QueueSkeleton /> : null}

        {queue.state === 'error' ? <QueueError message={queue.error} onRetry={() => void queue.reload()} /> : null}

        {queue.state === 'ready' && queue.items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Nobody is waiting"
            description="No one is in the triage queue. Patients join it as they link to your practice."
          />
        ) : null}

        {queue.state === 'ready' && queue.items.length > 0 ? (
          <>
            {queue.error ? (
              <div className="mc-dr-bar" data-tone="error" role="alert">
                <span className="mc-dr-bar__text">Couldn’t refresh the queue. This is the list as last loaded.</span>
                <button type="button" className="mc-dr-bar__link" onClick={() => void queue.reload(true)}>
                  Retry
                </button>
              </div>
            ) : null}

            {waiting === 0 ? (
              <div className="mc-dr-bar" role="status">
                <CheckCircle2 aria-hidden="true" />
                <span className="mc-dr-bar__text">Everyone in the queue is resolved. Nobody is waiting.</span>
              </div>
            ) : null}

            {groups.map((group) => (
              <TierGroup key={group.key} group={group} open={isOpen(group.key)} onToggle={() => toggle(group.key)}>
                {group.items.map((item) => (
                  <QueueRow
                    key={taskIdOf(item) || String(item.patient_id ?? '')}
                    item={item}
                    name={nameOf(item)}
                    actions={{
                      onOpen: () => openPatient(item),
                      onResolve: () => openResolve(item),
                      onChangeTier: () => openTier(item),
                      onMore: () => openItem(item),
                    }}
                  />
                ))}
              </TierGroup>
            ))}

            <p className="mc-dr-hint">
              Swipe a row to resolve it or change its tier. The same actions are behind the row’s end button.
            </p>
          </>
        ) : null}
      </div>
    </TabPage>
  );
};
