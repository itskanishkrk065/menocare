# 05 — Content and Microcopy Guidelines

*Grounded in Vercel `writing-guidelines`, `impeccable` `clarify`, and clinical safety constraints.*

---

## Core Writing Principles
1. **Be concise & precise**: Prefer crisp clinical labels (`Active Cohort`, `Needs Review`, `Past · Action Needed`) over multi-sentence explanations of obvious numbers.
2. **Preserve clinical truth**: Never turn screening observations into diagnoses; never display unsupported `% Confidence` claims or internal `[SYMPTOM_FLARE]` tokens.
3. **Human-readable symptoms**: Map internal symptom codes (`MD_MS`, `MD_AN`, `SO_FT`) to plain clinical names (`Mood Swings`, `Anxiety`, `Fatigue`).
4. **Honest loading & ellipsis**: Use Unicode ellipsis (`…`) on loading/saving states (`Saving…`, `Search patients…`).
5. **Action-oriented buttons**: Use clear verbs (`Edit Profile`, `Save Changes`, `Mark Reviewed`, `Open Chart`, `Book Consultation`).

---

## Screen-by-Screen Copy Refinement Plan

| Screen | Before | After |
|---|---|---|
| **Overview Header** | Generic multi-card subtitles & repeated telemetry prose | Editorial greeting (`Good morning, Dr. Sharma`) + concise summary strip (`Active Cohort`, `Needs Review`, `Visits Today`, `Past Pending`) |
| **Clinical Review Queue** | Verbose multi-paragraph alert descriptions + `XX% Confidence` prefix | 1-line finding title + patient + severity pill + date; full observation & recommended workup inside the slide-over drawer |
| **Consultations** | Past pending appointments grouped under `Upcoming`; raw `[SYMPTOM_FLARE]` prefix | Strict temporal tabs (`All`, `Today`, `Upcoming`, `Past · Action Needed`, `Completed`, `Cancelled`); clean reason text |
| **Patient Directory** | Prominent Clinic Pairing Code banner + long intro copy | Focused header (`Patient Cohort`), instant search placeholder (`Search by name, stage, or medication…`), clean stage/risk filters |
| **Patient Record (`Timeline`)** | Raw codes (`MD_MS: 1`, `SO_FT: 2`) | Readable labels (`Mood Swings: 1`, `Fatigue: 2`) |
| **Doctor Settings** | Non-existent / static | Clear sections (`Clinician Profile`, `Account & Pairing Code`, `Appearance & Accessibility`, `Clinical Notifications`), inline validation, and save confirmation |
