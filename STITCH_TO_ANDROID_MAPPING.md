# Stitch-to-Android Screen Mapping (Version B)

| Stitch Reference | Android Destination | Screen Purpose & Key Adaptations |
|---|---|---|
| `023692e4` Authentication Portal | `LoginScreen.kt` | Warm ivory canvas, `Newsreader` editorial brand header, Patient/Clinician pill switcher, `#FFFFFF` card, `#53634D` primary Sign In CTA, collapsible Debug Endpoint card |
| `677302a8` Patient Mobile Companion Dashboard | `PatientDashboardScreen.kt` | Personalized greeting + stage pill, Today's Check-In hero card, Live Symptom Burden card, 2x2 At-a-Glance indicators, grouped `Care & Tools` grid, conclusion-driven `Symptom Explorer` |
| `ae3c6e1f` Daily Check-In & Assessment | `AdaptiveCheckInSheet.kt` | Preserves 7 core + 6 rotating + adaptive follow-ups + voice/text extraction; **single-row 5-option horizontal severity selector** (`0 None` .. `4 Very Severe`) with equal width & zero wrapping; separate episode stepper |
| `d3b49c0c` Clinical Intake & MRS | `BaselineMrsSheet.kt` | Stitch tonal cards, single-row 5-option severity selector, calm progress bar |
| `cd3d8a0b` Cycle & Menstrual Dynamics | `PatientCalendarScreen.kt` | Stitch `#FFFFFF` monthly grid, bleeding/symptom dots, human-readable selected-day details via `SymptomCodeMapper`, expandable check-in breakdown |
| `e61fa653` HRT & Medication Tracker | `PatientCareScreen.kt` | Sage/Teal adherence hero card, scannable daily therapy cards (`Taken` vs `Due today`), clean frequency labels, Add Medication sheet |
| `add24d72` Biomarker Vault & Labs | `PatientLabsScreen.kt` | Upload card, clean lab report cards with truncated filename + tap-to-view full name dialog, biomarker status pills |
| `9323aa19` Clinical Profile & HRT Advisor | `PatientInsightsScreen.kt` & `PatientProfileScreen.kt` | Calm non-diagnostic observation cards (no raw `"70% confidence"`, no `"Dr. Dr."`, no scan directives), expandable clinician questions; clean profile & Stitch theme defaults |
| *Derived from `677302a8` + `9323aa19`* | `PatientTrendsScreen.kt` (Insights) | Plain-language pattern cards backed by fixed `SymptomTrendSummaryDto.confidence: String`, dynamic symptom chips, expandable numbers |
| *Derived from `323be2f1` & `a1ae082c`* | `PatientTelehealthScreen.kt`, `PatientChatScreen.kt`, `CareCompanionScreen.kt`, `ClinicalReportsScreen.kt`, `HealthJourneyScreen.kt` | Unified Stitch warm ivory canvas, `#FFFFFF` / `#FCF2EA` tonal cards, `#53634D` primary actions |
