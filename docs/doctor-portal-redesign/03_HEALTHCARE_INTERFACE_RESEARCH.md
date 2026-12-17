# 03 — Healthcare Interface Research (Outpatient Clinical Platforms)

## Methodology & Scope
Because the Mobbin MCP connector is not active in this session, no Mobbin screens or URLs are fabricated. Instead, legitimate web research (`search_web`) was conducted on established outpatient clinical platforms: **Healthie**, **Practice Better**, **athenahealth (athenaOne)**, and **Epic Outpatient**.

---

## Platform Findings

### 1. Healthie & Practice Better (Modern Virtual-First & Specialty Care)
- **Problem Solved**: Eliminates enterprise EHR bloat for longitudinal outpatient care (coaching, endocrinology, women's health, functional medicine).
- **Information Hierarchy**: Prioritizes a real-time **Actionable Queue** (unsigned notes, pending lab reviews, unread messages, intake submissions) over vanity KPI charts.
- **Navigation & Inspection**: Uses a **single-pane Patient Overview Drawer / Slide-Over** so clinicians can inspect recent activity, care plans, and notes without losing their queue position.
- **Content Density & Interaction**: Inline row quick-actions (*Send Message*, *Schedule*, *Open Chart*) and progressive disclosure in charting templates keep screens calm while preserving full clinical depth.

### 2. athenahealth (`athenaOne`)
- **Problem Solved**: Reduces physician inbox burnout via exception-based routing.
- **Information Hierarchy**: Groups work into clear categorical buckets (Labs, Patient Messages, Refills, Consultations) and surfaces **exceptions** needing clinician judgment rather than repeating normal baseline data.
- **Scheduling UX**: Clear status-driven appointment lists separated by visit state and reason for visit, paired with straightforward confirmation/completion actions.

### 3. Epic Outpatient (`Hyperspace` / `In Basket`)
- **Problem Solved**: Safely handles high-acuity clinical review with contextual evidence.
- **Information Hierarchy**: **Split-pane contextual review** — clicking an inbox item or lab result opens the supporting clinical context alongside the action controls (`Approve`, `Review`, `Open Chart`), avoiding disorienting full-page jumps.
- **Lesson for MenoCare**: Keep the Review Queue compact; open full observation context, recommended workup, and `Open Patient Chart` / `Mark Reviewed` inside a contextual slide-over drawer.

---

## Core Design Principles Translated to MenoCare Doctor Portal

1. **Exception-First Overview**: Put unreviewed clinical observations and today's schedule first; move static cohort totals into a quiet summary strip.
2. **Slide-Over Contextual Review**: Clicking a queue item opens a slide-over drawer with full clinical context and one-click `Mark Reviewed` / `Open Chart` actions, preserving scroll position.
3. **Clean Patient Discovery**: Dedicated Patient Directory focused on search, stage/risk filtering, and cohort status—never cluttered with onboarding/pairing banners.
4. **Honest Temporal Scheduling**: Separate `Today`, `Upcoming`, and `Past · Action Needed` appointments so overdue visits are immediately actionable.
5. **Single-Record Depth via Tabs**: Keep the patient's chart structured into clear tabs (`Timeline`, `Trends`, `Screening`, `Labs`, `HRT Advisor`, `SOAP Notes`, `Messages`) rather than one endless scroll of cards.
6. **Relocate Administrative Setup**: Clinic Pairing Code and practice profile belong in **Doctor Settings**, not in the Patient Directory.
7. **Concise Clinical Microcopy**: Replace multi-sentence metric explanations and raw symptom codes (`MD_MS`) with crisp clinical labels (`Mood Swings`).
