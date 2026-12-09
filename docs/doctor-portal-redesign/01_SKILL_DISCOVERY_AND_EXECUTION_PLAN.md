# 01 — Skill Discovery and Execution Plan

## Purpose
Before designing or refining the MenoCare Doctor Portal, all installed Antigravity, project-level (`.agent/skills`, `.agents/skills`), and plugin skills were inspected alongside `PRODUCT.md` and `DESIGN.md` to establish a coordinated, non-overlapping execution plan.

---

## Discovered Skill Execution Matrix

| # | Skill | Availability | Exact Location / Source | Actual Responsibility & Instructions | Execution Stage | Required Output |
|---|---|---|---|---|---|---|
| 1 | **UI/UX Pro Max** | Available | `.agents/skills/ui-ux-pro-max/SKILL.md` | Design-system search (`scripts/search.py`), 10-priority UX rules (A11y, Touch, Perf, Style, Responsive, Typography & Color, Animation, Forms, Nav, Charts). | Stage 2 (Design Direction) | `02_DESIGN_DIRECTION.md` + design tokens aligned with `DESIGN.md`. |
| 2 | **Mobbin (`best-practices`)** | Plugin skill present; **Mobbin MCP tools unavailable** in session | `~/.gemini/config/plugins/mobbin/skills/best-practices/SKILL.md` | Real-world app screen/flow search. Per `best-practices/SKILL.md`, Mobbin MCP is not connected in this session; no findings may be fabricated. | Stage 3 (Research) | Substituted with `search_web` clinical EHR research (`Healthie`, `Practice Better`, `athenahealth`, `Epic`). |
| 3 | **Impeccable** | Available | `.agent/skills/impeccable/SKILL.md` | Context-aware craft (`scripts/impeccable context`), `Operate` mode precision/restraint, critique & polish without generic SaaS cards. | Stage 4 (Critique) & Stage 8 (Final Review) | `04_IMPECCABLE_DESIGN_CRITIQUE.md` + implementation critique. |
| 4 | **Writing Guidelines (Vercel Verbal equivalent)** | Available (`writing-guidelines`) | `.agents/skills/writing-guidelines/SKILL.md` | Prose/UI copy audit for conciseness, clarity, precision, and removal of redundant explanations. (Standalone "Vercel Verbal" skill name is not installed; `writing-guidelines` is the installed Vercel copy skill.) | Stage 5 (Microcopy) & Stage 8 (Final Copy Check) | `05_CONTENT_AND_MICROCOPY_GUIDELINES.md` + screen-by-screen copy plan. |
| 5 | **UX Motion** | Available | `.agent/skills/ux-motion/SKILL.md` | 20 motion principles (100–300ms snappy timing, `cubic-bezier(0.16, 1, 0.3, 1)`, origin awareness, fast closing, interruptible motion, mandatory `prefers-reduced-motion`). | Stage 6 (Motion Spec) | `06_MOTION_AND_INTERACTION_SPEC.md` + CSS/Framer transitions. |
| 6 | **Web Design Guidelines** | Available | `.agents/skills/web-design-guidelines/SKILL.md` + `references/command.md` | Accessibility (`aria-label`, semantic HTML, `focus-visible`, `aria-live`), forms, `tabular-nums`, `min-w-0`, reduced-motion, touch targets, overscroll containment. | Stage 7 (A11y Audit) & Stage 8 (Final Audit) | `07_ACCESSIBILITY_AND_WEB_QUALITY_AUDIT.md` + code fixes. |
| 7 | **Vercel React Best Practices & Composition Patterns** | Available | `.agents/skills/vercel-react-best-practices/SKILL.md`, `.agents/skills/vercel-composition-patterns/SKILL.md` | Component composition, avoiding boolean-prop bloat, clean React state & rendering performance. | Stage 8 (Implementation) | Clean modular React components in `frontend/src/components/doctor/`. |

---

## Unavailable / Substituted Capabilities
- **Mobbin MCP (`search_screens`, `search_flows`)**: Not connected in the active MCP server list. Substituted with targeted `search_web` research of real outpatient clinical platforms (`Healthie`, `Practice Better`, `athenahealth`, `Epic`), with zero fabricated Mobbin URLs or screenshots.
- **Standalone "Vercel Verbal" skill**: Not present by that exact name; substituted with the installed Vercel `writing-guidelines` skill (`author: vercel`) plus `impeccable` `clarify` principles.
- **Impeccable Context Notice**: `impeccable context` loaded `PRODUCT.md` and `DESIGN.md` ("The Healing Sanctuary") and flagged `platform-native-evidence` (handled per skill directive without altering project scope).

---

## Execution Sequence
1. **Design Direction** (`ui-ux-pro-max` + `DESIGN.md` + Patient Portal visual benchmark) $\rightarrow$ `02_DESIGN_DIRECTION.md`
2. **Clinical Product Research** (`search_web` on Healthie, Practice Better, athenahealth, Epic) $\rightarrow$ `03_HEALTHCARE_INTERFACE_RESEARCH.md`
3. **Critical Design Audit** (`impeccable`) $\rightarrow$ `04_IMPECCABLE_DESIGN_CRITIQUE.md`
4. **Interface Language Audit** (`writing-guidelines`) $\rightarrow$ `05_CONTENT_AND_MICROCOPY_GUIDELINES.md`
5. **Motion & Interaction Spec** (`ux-motion`) $\rightarrow$ `06_MOTION_AND_INTERACTION_SPEC.md`
6. **Accessibility & Web Quality Audit** (`web-design-guidelines`) $\rightarrow$ `07_ACCESSIBILITY_AND_WEB_QUALITY_AUDIT.md`
7. **Cross-Skill Synthesis, Code Refinements & Verification** $\rightarrow$ `08_FINAL_IMPLEMENTATION_AND_VERIFICATION.md`
