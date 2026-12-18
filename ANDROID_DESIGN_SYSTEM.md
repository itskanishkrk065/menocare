# MenoCare Android Design System Specification

**Source Basis:** `DESIGN.md`, `frontend/src/index.css`, `frontend/tailwind.config.js`, `frontend/public/menocare-icon.png`, `android/app/src/main/kotlin/com/menocare/app/core/theme/`

---

## 1. Brand Identity & Iconography

- **Approved Brand Icon**: `frontend/public/menocare-icon.png` (purple/lavender Venus-pause emblem with deep navy outline).
- **Android Integration**:
  - Replace the default green Android robot launcher icons (`ic_launcher_foreground.xml` / `ic_launcher_background.xml` / `mipmap-*`) with adaptive icon assets generated from `menocare-icon.png` on a clean warm `#FAF8F3` / `#F5F1E9` background.
  - Display `menocare-icon.png` in `LoginScreen` header, `MenoCareTopBar` brand badge, and splash screen (`androidx.core:core-splashscreen`).

---

## 2. Color System (Editorial Eucalyptus + 5 Official Palettes)

### 2.1 Default Palette (`sage` — Editorial Eucalyptus & Alabaster)

| Semantic Role | Light Mode Hex | Dark Mode Hex | Usage |
| :--- | :--- | :--- | :--- |
| `background` (Canvas) | `#F5F1E9` / `#F7F6F2` | `#0E1513` | Screen canvas (warm alabaster, never pure `#FFFFFF` or `#000000`) |
| `surface` (Card) | `#FAF8F3` | `#16201D` | Elevated bento cards, sheets, dialogs |
| `surfaceVariant` (Muted/Oat) | `#F1ECE2` / `#E9E2D5` | `#1F2C28` | Secondary containers, input backgrounds, chips |
| `primary` | `#1E4D44` / `#4A5F43` | `#56C2AD` | Primary CTAs, active nav indicator, key metrics |
| `primaryContainer` | `#E4EFE6` (`SageSoft`) | `#233B34` | Selected chips, Daily Pulse highlight, subtle banners |
| `onBackground` / `onSurface` | `#2E2924` (`Charcoal`) | `#F2EDE4` | Primary headings and body text |
| `onSurfaceVariant` | `#544E45` (`CharcoalMuted`) | `#B8B2A6` | Subtitles, axis labels, helper text |
| `outline` / `outlineVariant` | `#E2DBD0` (`BorderWarm`) | `#2E3D38` | `1.dp` hairline card borders |
| `error` / `errorContainer` | `#A64134` / `#FAEDE9` | `#E57373` / `#3B1E1A` | Red-flag alerts, validation errors |

### 2.2 Semantic Clinical & Pastel Accents (`index.css:28-56`)
- **Vasomotor / Alert Warmth**: Blush `#F8DDD6` (fill) / `#D98C7A` (strong) / Peach `#8C371D` (high-contrast text)
- **Sleep / Cognitive**: Lavender `#E6DFF2` (fill) / `#8E7FB8` (strong) / `#654B7C` (text)
- **Hydration / Labs / Teal**: Powder Blue `#DAE9F1` (fill) / `#6FA3BF` (strong) / Teal `#527772`
- **Energy / Mild Caution**: Butter `#F9ECC9` (fill) / `#E0B04F` (strong) / Sand `#B08E3E`

### 2.3 Multi-Palette Support (Synced with `/patients/personalisation`)
Support all 5 web palettes in `Theme.kt`:
1. `sage` (Light `#F7F6F2` / `#1E4D44`; Dark `#0E1513` / `#56C2AD`)
2. `blush` (Light `#FFF7F5` / `#713747`; Dark `#1D1518` / `#D9889B`)
3. `teal` (Light `#F5F8F5` / `#326C70`; Dark `#141C1D` / `#6FB8BD`)
4. `lavender` (Light `#FAF7FC` / `#66517D`; Dark `#18151E` / `#B49ED1`)
5. `terracotta` (Light `#FBF5ED` / `#A6533F`; Dark `#1C1614` / `#E08F79`)

> Note: Existing `Theme.kt` ignores `darkTheme`. Phase 2 must wire both `LightColorScheme` and `DarkColorScheme` per palette.

---

## 3. Typography (`Newsreader` + `Figtree`)

Replace system default fonts in `Type.kt` with bundled `.ttf` resources in `res/font/`:
- **Display / Editorial Headlines (`Newsreader`)**:
  - `displaySmall`: `Newsreader` Medium, `30.sp`, lineHeight `36.sp`
  - `headlineLarge`: `Newsreader` SemiBold, `26.sp`, lineHeight `32.sp`
  - `headlineMedium`: `Newsreader` SemiBold, `22.sp`, lineHeight `28.sp`
  - `titleLarge`: `Newsreader` Medium, `18.sp`, lineHeight `24.sp`
- **UI & Clinical Data (`Figtree`)**:
  - `titleMedium`: `Figtree` SemiBold, `16.sp`, lineHeight `22.sp`
  - `bodyLarge`: `Figtree` Normal, `16.sp`, lineHeight `24.sp`
  - `bodyMedium`: `Figtree` Normal, `14.sp`, lineHeight `20.sp`
  - `labelLarge`: `Figtree` Medium, `14.sp`, lineHeight `20.sp`
  - `labelMedium`: `Figtree` Medium, `12.sp`, lineHeight `16.sp`
  - `labelSmall`: `Figtree` Medium, `11.sp` (minimum 11sp floor; fix existing `10.sp`)
- **Numeric Tabular Alignment**: Apply `fontFeatureSettings = "tnum"` on KPI numbers, timers, dates, and chart readouts.
- **Text Scale Accessibility**: Multiply base typography sizes by `1.0f` (`standard`), `1.125f` (`large`), or `1.25f` (`xlarge`) from `PersonalisationProfile`.

---

## 4. Shape, Spacing, Elevation & Native Android Ergonomics

- **Spacing Scale**: `4.dp`, `8.dp`, `12.dp`, `16.dp` (standard card inner padding & screen horizontal margin), `20.dp`, `24.dp` (section gap). Compact density reduces card padding to `12.dp`.
- **Shapes (`Shapes.kt`)**:
  - Cards / Bento containers: `RoundedCornerShape(20.dp)` with `1.dp` `BorderStroke(1.dp, outline)` and `0.dp`–`1.dp` elevation (editorial flat warmth, avoiding heavy drop shadows).
  - Chips / Badges: `RoundedCornerShape(12.dp)` or `CircleShape`.
  - Buttons / Inputs: `RoundedCornerShape(14.dp)`, minimum `48.dp` height (`52.dp` when `large_controls` enabled).
- **Touch Targets & Accessibility**:
  - Minimum `48.dp x 48.dp` touch target on all interactive icons, calendar day cells, and Likert buttons.
  - Full `semantics { contentDescription = ... }` on custom `Canvas` charts, body hotspot regions, and breathing animation states.
  - Respect `motion_preference == "reduced"` by disabling or shortening non-essential spring/infinite transitions.
