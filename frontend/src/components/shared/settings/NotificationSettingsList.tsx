import React from 'react';
import { Bell } from 'lucide-react';
import { Switch } from '../Switch';
import { SettingsCard } from './SettingsShell';

export interface NotificationToggleItem {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface NotificationSettingsListProps {
  title?: string;
  description?: string;
  headerAction?: React.ReactNode;
  items: NotificationToggleItem[];
  children?: React.ReactNode;
}

export function NotificationSettingsList({
  title = 'Notifications & Reminders',
  description = 'Control what notifications appear and how they reach you.',
  headerAction,
  items,
  children,
}: NotificationSettingsListProps) {
  return (
    <SettingsCard
      title={title}
      description={description}
      icon={<Bell className="w-4 h-4" aria-hidden="true" />}
      headerAction={headerAction}
    >
      <div className="divide-y divide-[var(--card-border)]">
        {items.map((item) => (
          <div
            key={item.id}
            className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
          >
            <label htmlFor={`switch-${item.id}`} className="min-w-0 flex-1 cursor-pointer">
              <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                {item.title}
              </span>
              <span className="block text-[12px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                {item.description}
              </span>
            </label>
            <Switch
              id={`switch-${item.id}`}
              checked={item.checked}
              onChange={item.onChange}
              ariaLabel={item.title}
            />
          </div>
        ))}
      </div>

      {children && <div className="pt-4 border-t border-[var(--card-border)] space-y-4">{children}</div>}
    </SettingsCard>
  );
}
