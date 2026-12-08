# Google Stitch Mobile Screen Mapping (`stitch_assets/`)

Total Stitch assets inspected: **18 screens** (7 Patient/Shared Mobile, 1 Web Overview, 10 Clinician Mobile).

## Patient & Shared Mobile Stitch References

| Stitch Screen ID / Name | Target Android Screen(s) | Key Design Patterns Adopted |
|---|---|---|
| `023692e4` — Authentication Portal | `LoginScreen.kt` | Editorial MenoCare header, Patient/Clinician segmented control, clean outlined fields, high-contrast primary CTA, non-intrusive debug server card |
| `677302a8` — Patient Mobile Companion Dashboard | `PatientDashboardScreen.kt` | Greeting + stage pill, Today's Check-In hero card, clean Daily Symptom Burden summary, grouped Quick Actions (`Care & Tools`), bottom navigation with raised Check-In FAB |
| `ae3c6e1f` — Daily Check-In | `AdaptiveCheckInSheet.kt` | Linear step progress indicator, plain-language symptom cards, 0–4 tactile severity chips (`None` to `V.Sev`), episode stepper, optional voice/text note, sticky bottom primary CTA |
| `d3b49c0c` — Clinical Intake (MRS) | `BaselineMrsSheet.kt` | Domain-grouped Menopause Rating Scale sliders/chips with clear 0–4 descriptions and calm progress feedback |
| `cd3d8a0b` — Cycle Dynamics | `PatientCalendarScreen.kt` | Monthly cycle grid with bleeding intensity dots & vasomotor markers, clean selected-day bottom/detail card with human-readable symptom labels |
| `e61fa653` — HRT Medication Tracker | `PatientCareScreen.kt` | 30-day adherence summary banner, scannable daily therapy checklist cards with dose/timing badges, quick log toggle, Add Medication sheet |
| `add24d72` — Biomarker Vault (Labs) | `PatientLabsScreen.kt` | Clean upload card, structured lab report list with truncated filenames (tap to view full name), plain-language analyte status pills (`In Range` / `Out of Range`) |

## Secondary Patient Screens (Aligned to Stitch Design Language)
- **Insights / Symptom Trends** (`PatientTrendsScreen.kt`): Aligned with `677302a8` card hierarchy — window selector (`7d / 30d / 90d`), domain filter chips (`All`, `Vasomotor`, `Sleep`, `Mood`, `Cognitive`), trajectory chart, and plain-language Pattern Summary cards.
- **Clinical Insights / Alerts** (`PatientInsightsScreen.kt`): Calm tonal observation cards separating recorded facts, discussion points, non-diagnostic disclaimer, and expandable clinician questions.
- **Telehealth & Care Chat** (`PatientTelehealthScreen.kt`, `PatientChatScreen.kt`): Structured request form, clear appointment status badges, and clean message bubbles.
