# 07 — Accessibility and Web Quality Audit

*Audited against `.agents/skills/web-design-guidelines/references/command.md` (WCAG 2.2 AA target).*

---

## Audit Checklist & Findings

| Area | Guideline | Current Status / Action |
|---|---|---|
| **Semantic HTML & Landmarks** | Use `<nav>`, `<main>`, `<button>`, `<a>`, hierarchical headings | Verified in `DoctorDashboard`, `Navbar`, `DoctorBottomNav`; ensure `DoctorSettingsView` and drawers use semantic headings and `<button type="button">`. |
| **Keyboard & Focus Visibility** | Visible `:focus-visible` rings; `Escape` closes drawers/modals; no `outline-none` without replacement | Ensure Observation Detail Drawer in `DailyCommandCenter.tsx` supports `Escape` key dismissal, `role="dialog"`, `aria-modal="true"`, and `overscroll-behavior: contain`. |
| **Non-Color Clinical Indicators** | Critical/moderate alerts must not rely on color alone | Severity badges include explicit text (`URGENT`, `HIGH`, `MODERATE`, `REVIEW`) alongside icons and high-contrast fills (`#BA1A1A` on `#FFDAD6`). |
| **Typography & Numeric Alignment** | `tabular-nums` on metric/date columns; minimum `12px` metadata; `min-w-0` on flex children | Apply `tabular-nums` to summary strip metrics and queue/schedule counts; enforce `min-w-0` on flex rows to prevent horizontal overflow on `390px` mobile. |
| **Forms & Validation** | Associated `<label htmlFor>`, `type="tel"` on clinic phone, inline error + `aria-live="polite"` feedback | Verify `DoctorSettingsView.tsx` binds explicit `htmlFor`/`id` pairs, `aria-live="polite"` on save/error banners, and disables submit while saving. |
| **Touch Targets** | `>= 44×44px` interactive targets on mobile | `DoctorBottomNav.tsx` buttons use `min-w-[48px] min-h-[48px]`. |
| **Reduced Motion** | Respect `@media (prefers-reduced-motion: reduce)` | Ensure `index.css` / motion utilities honor `prefers-reduced-motion: reduce` globally. |
