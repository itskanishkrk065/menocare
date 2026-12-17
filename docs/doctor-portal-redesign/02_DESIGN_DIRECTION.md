# 02 — Design Direction (UI/UX Pro Max + MenoCare Design System)

## 1. Chosen Design Philosophy
**"Clinical Sanctuary — Calm Precision in `Operate` Mode"**

The MenoCare Patient Portal succeeds because it feels unhurried, warm, and legible: one dominant workspace, restrained color, hairline boundaries, and clear primary actions. The Doctor Portal shares the same MenoCare DNA (`DESIGN.md`: *"The Healing Sanctuary"*) while shifting from personal reflection to **high-trust outpatient clinical triage**.

Rather than a generic SaaS KPI grid or a crowded legacy EHR, the Doctor Portal adopts an **editorial clinical workbench**:
- **Summary strip over KPI card walls**: Key practice counts live in a single hairline-divided strip, reserving visual weight for the **Clinical Review Queue** and **Patient Record**.
- **Progressive disclosure over inline prose walls**: Observations show patient, finding title, severity, and timestamp in the queue; full clinical reasoning, differential context, and actions open in a slide-over **Observation Detail Drawer**.

## 2. Visual Identity
- **Canvas**: Warm Ivory (`#F5F1E9` / `var(--bg-canvas)`)
- **Surface**: Soft Cream (`#FAF8F3` / `var(--card-bg)`)
- **Primary Brand & Action**: Deep Botanical Sage (`#5B6F54` / `var(--primary)`), hover `#4A5F43`
- **Supporting Accents**: Muted Teal (`#7A9B96`), Warm Peach (`#E0AB95`), Soft Lavender (`#B8A6C8`)
- **Hairline Borders**: `#E2DBD0` (`var(--card-border)`) — tonal layering replaces heavy drop shadows.

## 3. Typography System
- **Display / Editorial Headings**: `Newsreader` (serif) — greets the clinician (`Good morning, Dr. Sharma`) and anchors patient headers.
- **UI / Clinical Data / Controls**: `Figtree` (sans-serif) — clean legibility at `14px–16px` body, `12px–13px` metadata, with `font-variant-numeric: tabular-nums` on counts, dates, lab values, and symptom scores.

## 4. Colour System & Clinical Semantics
- **Urgent / High Severity**: Muted Terracotta / Crimson (`#BA1A1A` on `#FFDAD6` / `#FFF4F2`) paired with explicit text labels (`URGENT`, `HIGH`) and icons — never color alone.
- **Moderate / Review**: Warm Amber (`#92400E` on `#FEF3C7`) with explicit `MODERATE` / `REVIEW` badge.
- **Stable / Normal**: Botanical Sage (`var(--primary)` on `var(--accent-soft)`).

## 5. Spacing & Layout Principles
- **Tokens**: `4px` (`xs`), `8px` (`sm`), `16px` (`md`), `24px` (`lg`), `32px` (`xl`).
- **Desktop Composition (`lg+`)**:
  - Top bar (`Navbar`): MenoCare mark, `Doctor Portal` badge, primary horizontal/tab navigation (`Overview`, `Patients`, `Consultations`, `Labs`, `Messages`, `Settings`), clinician identity, and `Sign Out`.
  - **Practice Overview (`DailyCommandCenter`)**: Editorial header + hairline-divided summary strip on top; asymmetric **65% / 35% split** below (`Clinical Review Queue` + `Recent Patient Activity` on the left; date-audited `Schedule` + `Cohort Stages` on the right).
- **Mobile Composition (`<768px`)**: Single-column stack with bottom navigation (`DoctorBottomNav`: `Command`, `Cohort`, `Visits`, `Labs`, `Chat`, `Settings`) and `pb-24` clearance.

## 6. Navigation Direction
- **6 top-level destinations**: `Overview`, `Patients`, `Consultations`, `Labs`, `Messages`, `Settings`.
- **Contextual sub-navigation**: Patient records open cleanly from Overview, Patients, or Consultations with a clear `Back to ...` breadcrumb and organized record tabs (`Timeline`, `Trends`, `Screening`, `Labs`, `HRT Advisor`, `SOAP Notes`, `Messages`).

## 7. Component & Data Presentation Philosophy
- **Rows & Lists over Cards**: Clinical queues, cohort directories, and appointment schedules use scannable hairline-divided rows instead of nested rounded cards.
- **Strict Date Auditing**: Appointments are segmented by real temporal state (`Today`, `Upcoming`, `Past · Action Needed`, `Completed`, `Cancelled`) so past pending visits never appear as upcoming.
- **Honest Clinical Language**: Preserve screening/observation framing; never surface unsupported `% Confidence` numbers or raw internal codes (`MD_MS`, `SO_FT`) to clinicians.

## 8. Responsive & Accessibility Principles
- Minimum `44×44px` touch targets on mobile nav and icon buttons.
- Zero horizontal overflow at `390px`, `768px`, `1024px`, and `1440px`.
- Visible `:focus-visible` rings, semantic `<button>` / `<nav>` / `<main>` landmarks, and `prefers-reduced-motion` support.
