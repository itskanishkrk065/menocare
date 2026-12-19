# The phone layout

Phones get their own layout. It is not the desktop portal squeezed into a narrow window: the same
theme, the same data and the same actions, arranged the way people use a phone.

## What guides the design

These decisions follow established guidance (Apple's tab bar, sheet and swipe-action
conventions, Material's navigation bar and bottom sheets, WCAG's touch-target sizes) and what is
known about how people use health apps. They were not re-checked against live sources when this
was written.

| Concern | Decision |
| --- | --- |
| One-handed use | Everything you tap often sits in the bottom third: a floating tab bar, the main action of a screen near it, buttons full-width at the bottom of forms. The top bar holds only the title and one or two icons. |
| Touch targets | Nothing tappable is smaller than 44 x 44 pt (tab icons sit in a 46 x 44 area even when the glyph is 22 px). |
| Anxious readers | One calm number per screen, in the patient's own words, with what to do next next to it. Red is reserved for things a clinician must see. Clinical wording comes from the engines unchanged; the layout only decides where it sits. |
| Logging must feel light | The check-in is the raised middle button and the first card of Today. A streak and a seven-day strip show progress without scolding. |
| Not a wall of information | Each tab shows a summary; details are one tap away on a page that slides in, or a sheet that slides up from the bottom. |
| Nothing is lost by accident | A destructive swipe removes the row and offers Undo for a few seconds. Actions that change clinical state ask first. |
| Glance privacy | An eye button on Today hides numbers and names for when the phone is opened in public. |
| Movement has meaning | A new page slides in from the right and leaves with the back button, a swipe from the left edge, or the browser's back. Tabs cross-fade. Sheets follow the finger. Everything is still under "reduce motion". |
| Busy clinicians | The queue is scannable in three seconds: a tier band, "why now" as the first line, and the two things worth doing a swipe away. |

## How it is built

```
frontend/src/mobile/
  useIsMobile.ts        phones (portrait up to 767 px, landscape phones) get this layer
  MobileRoot.tsx        the frame: tab page, pages pushed over it, sheets, toasts, browser-back handling
  TabBar.tsx            floating tab bar with a raised middle action
  TabPage.tsx           a tab's screen: bar that stays, large title that scrolls away, pull-to-refresh
  controls.tsx          SwipeRow, SegmentedControl, ListRow, Pressable, Ring, Skeleton, EmptyState, haptics
  mobile.css            styles, all scoped to .mc-mob-*
  PatientMobileShell.tsx, doctor/DoctorMobileShell.tsx   join the frame to each portal's navigation state
  patient/*, doctor/*   the screens built for the phone
```

The portals keep their own navigation state (the active tab). A shell decides what that state
means on a phone:

- **Patient**: four tabs, Today, Insights, Cycle and Care, with the check-in as the raised middle
  button. Reports, My MenoCare, Settings, Lab Results, Care Companion and My Journey are pages over
  the tabs. "More" (the menu button) opens a sheet.
- **Doctor**: four tabs, Today, Patients, Schedule and Messages, with the queue as the raised
  middle button. A patient's record, Labs and Settings are pages over the tabs.

Screens built for the phone replace the desktop content of a tab. A tab without one shows the
desktop content inside the frame, so every feature keeps working while screens are added. The
data and the actions come from the portal, which already loads them; a screen receives them as
props (see `contracts.ts`) and never loads anything the portal already has.

## Using the frame

```tsx
import { TabPage } from '../TabPage';
import { ListRow, Pressable, SectionTitle, SwipeRow, useHaptics } from '../controls';
import { useMobileChrome } from '../MobileRoot';
import { Rise } from './TodayScreen';   // fade-and-lift entrance that respects "reduce motion"

const screen = (
  <TabPage title="Cycle" largeTitle="Your cycle" subtitle="December" onRefresh={props.onRefresh} right={<PatientMoreButton />}>
    <div className="mc-mob-section space-y-6">{/* cards */}</div>
  </TabPage>
);
```

- `useMobileChrome()` gives `pushSheet`, `closeSheet(then)` and `showToast(message, { label, onClick })`.
  Only call it inside the mobile layer.
- `SwipeRow` takes `actions` (revealed by dragging left) and `leading` (dragging right). Mark one
  action `fullSwipe` for a long swipe. Give the same action on the screen the row opens too.
- Cards: `className="mc-mob-card"`; a tappable one adds `mc-mob-card--tap`. Rows: `mc-mob-row`.
- Section spacing: wrap content in `<div className="mc-mob-section space-y-6">`. The frame adds
  the space under the tab bar.
- Colours and fonts come from the theme variables (`--primary`, `--card-bg`, `--text-secondary`,
  `--accent-soft`, `--sage-fill`, `--blush-fill`...) and the tailwind aliases (`sage`, `ivory`,
  `cream`, `oat`, `charcoal`, `peach`, `lavender`, `sand`). Titles that carry a screen use the
  serif (`font-serif`), as on desktop; everything else is Figtree.

## The patient screens

Each tab's screen is split by what it shows. All of them live in `frontend/src/mobile/patient/`.

| Tab | Files | What it does |
| --- | --- | --- |
| Cycle | `CycleScreen.tsx`, `CycleCalendar.tsx`, `CycleDaySheet.tsx`, `CyclePredictionCard.tsx`, `cycleDay.ts` | Calendar segment. A month built for a thumb: Monday-first, cells at least 40pt wide, bleeding days tinted by flow with one to four marks, the predicted window dashed, today filled. A day opens a sheet with what was logged. The prediction, its window, confidence and the engine's notes sit in one card with the days since bleeding and the stage. |
| Cycle | `CycleMedications.tsx`, `CycleMedicationSheets.tsx` | Medications segment. A tap (or a short swipe right) marks a dose taken, optimistically; a swipe left offers Delete, which takes the row away and offers Undo for five seconds. The same actions are in each row's detail sheet, reached by its "About" button. The adherence ring is the one thing a screen loads itself. |
| Care | `CareScreen.tsx` | The next visit, the visits after it and the earlier ones, then the care team (messages, lab results, Care Companion with the questions waiting), then four things to do. Empty states say what to do next. |
| Insights | `InsightsScreen.tsx`, `InsightsSummary.tsx`, `InsightsPatterns.tsx`, `InsightsTrends.tsx`, `insightsModel.ts` | The eligibility line, what the score engine can say, patterns as cards that open into what they mean and what to do, earlier ones folded away, next steps, trends with a sparkline that open into a sheet, where the burden sits, and links to My Journey and the report. |
| Check-in | `CheckInStepper.ts`, `CheckInSteps.tsx`, `checkInAnswers.ts` | The check-in one question at a time (below). `InteractiveCheckInModal.tsx` keeps every answer and handler; these files only lay the questions out. |

What they hold to:

- Nothing is loaded that the portal already passes in. Only the adherence ring fetches, as the
  desktop card does.
- A sentence about the patient's health comes from a payload unchanged; the layout only decides
  where it sits. Where the portal has not handed a screen its data yet (an optional prop in
  `contracts.ts`), the screen says so rather than showing an empty state.
- A destructive swipe offers Undo at once, while the removal is still on its way.

The check-in on a phone shows one question per step: a progress line ("3 of 13"), the question in
large type, the 0-4 choice as rows at least 44pt tall, and a move to the next step 350 ms after a
choice. A rating above none on a symptom whose episodes are counted waits for the number first.
Back goes one step; Skip leaves a question for later. Follow-ups the answers trigger arrive as
their own steps after the daily questions, then the optional note, then a review of every answer
with Complete. A session opens on the first question without an answer, or on the review when all
are answered; Complete with a gap left goes to that question and comes back. The desktop form is
unchanged.

Extra styles are in `mobile-patient.css`, scoped to `.mc-mob-pt-*`, `.mc-mob-cal-*` and
`.mc-mob-ck-*`.

## The doctor screens

Three tabs have screens of their own, in `frontend/src/mobile/doctor/`. Schedule and Messages
still show the desktop sections inside the frame.

| Tab | Files | What it does |
| --- | --- | --- |
| Today | `HomeScreen.tsx`, `home/AttentionList.tsx`, `home/ScheduleToday.tsx` | The doctor and the clinic, four numbers (observations to review, critical, patients, visits today), then "Needs attention now": the most severe unreviewed observations, each with its own Review button, the rest of the row opening the patient. Then today's visits, or what is free, and two ways onward: Labs and the queue. |
| Queue | `QueueScreen.tsx`, `queue/*` | The triage queue by tier, the urgent group open and the others folded, each with its count. A row: the tier's colour, the patient, the score, the first reason as "why now" and one more, the status and an override mark. Where the engine's second opinion disagrees, one calm line gives its tier and score; the two are never merged. Drag left for Resolve and Change tier; the row's end button lists the same actions with every reason. Both changes ask first and end with a toast; Resolve offers Undo. |
| Patients | `PatientsScreen.tsx`, `patients/*` | Search, the review-status control, and Stage, Age and Sort chips that open sheets. The count of results, then a row per patient: monogram, name, age and stage, open observations, and a calendar that schedules a visit (a drag left does the same). |
| Shared | `format.ts`, `ui.tsx`, `mobile-doctor.css` | Names, tiers, statuses and dates; the section header with its full-height link; styles scoped to `.mc-dr-*`. |

What they hold to:

- Nothing is loaded that the portal passes in. The queue is the one exception, because nothing
  else loads it: its screen loads it on opening, on pull and whenever `refreshKey` changes.
- Clinical text is the payload's. Reasons, observations and notes are shown as they arrive; red
  is the urgent tier alone, and observations use the theme's soft blush and butter.
- Every action a swipe reveals is also a button: the queue row's end button, the calendar at the
  end of a patient row.
- A patient's record opens over the Patients tab, whichever screen it is opened from.

On a phone the schedule section, which the frame shows without a page of its own, scrolls inside
the space the frame leaves it, and it and the messages inbox carry the "More" menu in their
headers (`components/doctor/PhoneMoreButton.tsx`, loaded only on a phone).

## Checking it

`docs` keeps no screenshots. To look at a phone screen during development, set the browser
window to 390 x 844 (or use the device toolbar) and sign in.
