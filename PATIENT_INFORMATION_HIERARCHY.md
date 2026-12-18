# MenoCare Patient Information Hierarchy (4-Tier Classification)

Every data point in the patient app is classified into one of four tiers so the default screen answers the patient's primary questions clearly without cognitive overload.

| Tier | Purpose | Examples | UI Placement |
|---|---|---|---|
| **1. Essential (Above the Fold)** | Answers *"How am I doing today?"*, *"What should I log?"*, and *"What needs attention?"* | Greeting & stage badge, Today's Check-In completion/CTA, Daily Symptom Burden summary + trend direction, Medications due today, Urgent/active care notifications | Top of Overview, primary summary cards |
| **2. Helpful (Scannable Cards)** | Answers *"What patterns are emerging?"* and *"How do I reach care?"* | Plain-language Symptom Explorer conclusions, Care & Tools grouped shortcuts (Cycle Calendar, Meds, Labs, Telehealth, Breathing, Baseline), 30-day Medication adherence summary, Selected-day cycle summary | Mid-scroll Overview cards, Insights Pattern cards, Care & More tabs |
| **3. Optional (Expandable / Drill-Down)** | Supporting context for curious patients or clinician visits | Full lab filename & raw analyte reference ranges, expanded recorded check-in values for a calendar day, detailed clinician discussion questions for an observation, raw episode counts per domain | Expandable (`Show details`) sections, Modal Bottom Sheets, Dialogs |
| **4. Internal (Never Shown to Patients)** | System identifiers, statistical test internals, raw network/parse errors | `CORE_VM_HF`, `ROT_MSK_BCK`, `"Mann-Kendall"`, `"p < 0.05"`, `"70.0% confidence"`, `"Recommended workup:"` scan directives, `"Dr. Dr."` duplicate prefixes, Kotlinx JSON stack traces | Mapped/sanitized in `SymptomCodeMapper.kt` & UI formatters; raw errors replaced with friendly retry copy |
