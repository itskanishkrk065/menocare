/**
 * Centralised, i18n-ready plain-language strings for the Modular Dashboard (Phase 7).
 * Reading level: Grade 6-8. No clinical jargon ("symptom score" not "burden",
 * "days logged" not "assessed days", "often together" not "co-occurrence",
 * "hot flashes & night sweats" not "vasomotor", "how strong" not "intensity").
 */

export const DASHBOARD_STRINGS = {
  common: {
    chartView: 'Chart',
    summaryView: 'Summary',
    details: 'Details',
    caveatLabel: 'About this card',
    caveatText: 'Based on your logs. Not a diagnosis or proof of cause.',
    urgentPatternLine: 'Severe pain or very heavy bleeding? Contact your doctor.',
    notEnoughData: 'Log a few more days to see your trend.',
    noDataRecorded: 'Nothing logged in this period yet.',
  },
  editor: {
    editButton: 'Edit Dashboard',
    bannerTitle: 'Editing your dashboard',
    bannerHint: 'Drag cards, use Move buttons, change sizes, or add from the library.',
    preview: 'Preview',
    exitPreview: 'Back to Edit',
    save: 'Save Layout',
    saving: 'Saving...',
    cancel: 'Cancel',
    restoreDefault: 'Restore Default',
    restoreConfirm: 'Restore the default dashboard layout? Your custom arrangement will be replaced.',
    addComponent: 'Add Component',
    savedSuccess: 'Dashboard layout saved.',
    restoredSuccess: 'Default dashboard restored.',
    libraryTitle: 'Component Library',
    librarySearchPlaceholder: 'Search components...',
    addedBadge: 'Added',
    addAction: 'Add',
    mandatoryBadge: 'Required',
  },
  components: {
    greeting_today: {
      title: 'Greeting & Today',
      description: 'Personal greeting, today status, and quick check-in actions.',
      emptyState: 'Ready whenever you are.',
    },
    current_health_status: {
      title: 'Current Health Status',
      description: 'Your 0–24 daily symptom score and comparison to the prior period.',
      emptyState: 'Log at least 3 complete days to see your trend.',
    },
    important_observations: {
      title: 'Health Observations',
      description: 'Key symptom patterns and top areas to watch.',
      emptyState: 'No special patterns noticed in your logs yet.',
    },
    next_steps: {
      title: 'Next Steps',
      description: 'Clear, practical actions based on your recent records.',
      emptyState: 'You are all caught up for now.',
    },
    todays_checkin: {
      title: "Today's Check-in",
      description: 'Daily check-in progress and quick start button.',
      emptyState: 'No check-ins recorded yet.',
    },
    personal_health_goals: {
      title: 'Personal Goals',
      description: 'Your private health goals from My MenoCare.',
      emptyState: 'Add a personal goal in My MenoCare to see it here.',
    },
    symptom_trends: {
      title: 'Symptom Trends',
      description: 'Daily scores over time with missing days shown as gaps.',
      emptyState: 'Complete check-ins to see your symptom trend.',
    },
    symptom_distribution: {
      title: 'Symptom Mix',
      description: 'Share of logged symptom points across symptom groups.',
      emptyState: 'Log symptoms to see how your logged points are distributed.',
    },
    symptom_comparison: {
      title: 'Symptom Changes',
      description: 'How each symptom compares with your previous period.',
      emptyState: 'Log a few more days to compare symptoms over time.',
    },
    symptom_calendar: {
      title: 'Symptom Calendar',
      description: 'Month view of logged days; tap a day to see its score.',
      emptyState: 'No days logged in this window yet.',
    },
    sleep_recovery: {
      title: 'Sleep & Recovery',
      description: '30-day sleep check-in strip and recent sleep trend.',
      emptyState: 'Your sleep history will appear here as you check in.',
    },
    hot_flashes_night_sweats: {
      title: 'Hot Flashes',
      description: 'Logged hot flash events and how strong they felt.',
      emptyState: 'Your hot flash history will appear here as you check in.',
      zeroLoggedState: 'No hot flashes have been logged during this period.',
    },
    mood_energy: {
      title: 'Mood & Energy',
      description: 'Separate trends for mood, anxiety, and fatigue.',
      emptyState: 'Log mood, anxiety, or fatigue to see trends here.',
    },
    cycle_period: {
      title: 'Cycle & Period',
      description: 'Recorded bleeding days and clearly labeled cycle estimates.',
      emptyState: 'Add cycle logs to begin building your cycle history.',
    },
    medication_care_plan: {
      title: 'Medications',
      description: 'Today’s medication checklist and 7-day adherence.',
      emptyState: "You haven't added medication information yet.",
    },
    appointments_insights: {
      title: 'Visits & Insights',
      description: 'Next visit status, saved insights, and doctor questions.',
      emptyState: 'No upcoming visits requested yet.',
    },
    my_week: {
      title: 'My Week',
      description: 'Quick view of your last 7 calendar days.',
      emptyState: 'No check-ins recorded in the last 7 days.',
    },
    good_days: {
      title: 'Good Days',
      description: 'Last 30 days shown by symptom level.',
      emptyState: 'Log check-ins to see your 30-day view.',
    },
    quick_log: {
      title: 'Quick Log',
      description: 'Fast buttons for supported daily logs.',
      emptyState: 'Ready to record.',
    },
    my_wins: {
      title: 'My Wins',
      description: 'Verified improvements compared with your prior period.',
      emptyState: 'Your progress is still taking shape.',
    },
    body_map: {
      title: 'Body Map',
      description: 'Recorded physical discomfort by body region.',
      emptyState: 'Structured body-region records are not collected.',
    },
    time_of_day: {
      title: 'Time of Day',
      description: 'When recorded symptom events occur.',
      emptyState: 'Event timestamps are not recorded.',
    },
    what_helps: {
      title: 'What Helps',
      description: 'Compare symptom days with recorded lifestyle factors.',
      emptyState: 'Not enough records yet.',
    },
  },
} as const;
