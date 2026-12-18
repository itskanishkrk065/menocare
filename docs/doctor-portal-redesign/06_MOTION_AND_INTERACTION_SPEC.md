# 06 — Motion and Interaction Specification

*Grounded in `.agent/skills/ux-motion/SKILL.md` (20 motion principles) and `web-design-guidelines/references/command.md`.*

---

## Timing & Easing Tokens
- **Primary Easing**: `cubic-bezier(0.16, 1, 0.3, 1)` (exponential ease-out — responsive start, calm settle).
- **Micro-interactions (buttons, chips, toggles)**: `150ms` (`transition-colors` / `transition-transform`).
- **Panels & Drawers (Observation Detail Drawer)**: `220ms` open, `160ms` close (fast closing principle).
- **List Stagger**: `<= 30ms` per item, capped under `250ms` total — never delay clinical scanning.
- **Compositor-Only**: Animate `transform` and `opacity` only; avoid `transition: all` on layout properties.

---

## Interaction Patterns by Surface

| Interaction | Behaviour | Reduced Motion (`prefers-reduced-motion: reduce`) |
|---|---|---|
| **Primary Navigation & Tab Switches** | Instant state swap with subtle `150ms` indicator/background transition | Instant swap (`0ms` transform) |
| **Observation Detail Drawer** | Slides in from right edge with backdrop fade (`220ms` open / `160ms` close), `overscroll-behavior: contain`, `Escape` key closes | Opacity cross-fade only (`120ms`), no slide translation |
| **Patient Selection & Record Navigation** | Immediate transition to patient chart with top-of-view scroll reset | Immediate |
| **Search & Filter Chips** | Immediate client-side filtering (`0ms` artificial delay); crisp active border/fill | Same |
| **Settings Edit / Save** | Inline `Edit Profile` $\rightarrow$ form unlock; `Save Changes` shows `Saving…` state, then inline confirmation banner | Same |
| **Hover States** | Subtle tonal surface shift (`hover:bg-[var(--surface-soft)]`) — no card scaling/jumping | Same |
