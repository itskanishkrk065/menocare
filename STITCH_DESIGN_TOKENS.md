# Google Stitch Design Tokens (`stitch_assets/`)

Extracted directly from the Tailwind/Material 3 theme configuration in all 17 Stitch HTML specifications.

## 1. Typography
- **Display / Editorial Headlines:** `Newsreader` (mapped cleanly in Android to editorial Serif `DisplayFontFamily`, high-contrast warm espresso ink `#1F1B16`)
- **Body / UI / Labels / Numeric Telemetry:** `Plus Jakarta Sans` (`BodyFontFamily` with tabular numerals `tnum` on scores & dates)

## 2. Color Palette (Stitch Botanical Light)
| Token | Hex | Role |
|---|---|---|
| `background` / `surface` | `#FFF8F4` | Warm ivory-cream canvas |
| `surfaceContainerLowest` | `#FFFFFF` | Elevated primary cards & inputs |
| `surfaceContainerLow` | `#FCF2EA` | Tonal secondary cards |
| `surfaceContainer` | `#F6ECE4` | Grouped containers & panels |
| `surfaceContainerHigh` | `#F1E6DE` | Active segments & chips |
| `surfaceContainerHighest` / `surfaceVariant` | `#EBE1D9` | Subtle tracks & dividers |
| `primary` | `#53634D` | Botanical Sage primary actions & active states |
| `onPrimary` | `#FFFFFF` | Text/icons on primary |
| `primaryContainer` | `#8E9F86` | Soft sage hero/highlight container |
| `onPrimaryContainer` | `#273623` | Deep forest ink on sage container |
| `primaryFixed` | `#D6E8CC` | Light botanical tint pill/badge |
| `secondary` | `#446460` | Eucalyptus Teal secondary accent |
| `secondaryContainer` | `#C7EAE4` | Soft mint-teal status container |
| `onSecondaryContainer` | `#4A6A66` | Teal ink on secondary container |
| `tertiary` | `#675876` | Soft Plum accent (neuro/sleep/calm) |
| `tertiaryContainer` | `#A593B4` | Muted lavender container |
| `tertiaryFixed` | `#EFDBFF` | Soft lavender pill |
| `onBackground` / `onSurface` | `#1F1B16` | Warm espresso primary text |
| `onSurfaceVariant` | `#444841` | Muted olive-charcoal secondary text |
| `outline` | `#747870` | Control borders |
| `outlineVariant` | `#C4C8BE` | Hairline 1dp card borders |
| `error` | `#BA1A1A` | Clinical attention / error |
| `errorContainer` | `#FFDAD6` | Soft error banner |

## 3. Shape, Spacing & Elevation
- **Screen horizontal padding:** `20.dp` (`MenoCareSpacing.md` / `lg`)
- **Section vertical gap:** `16.dp`–`20.dp`
- **Card internal padding:** `16.dp`–`20.dp`
- **Corner Radii:** Cards `20.dp` (`rounded-[20px]` / `rounded-2xl`), Inputs & Buttons `14.dp` (`rounded-[14px]` / `rounded-xl`), Pills `999.dp` (`rounded-full`), 5-option Severity cells `12.dp`
- **Card Styling:** Flat tonal layering (`surfaceContainerLowest` `#FFFFFF` or `surfaceContainerLow` `#FCF2EA`) with `1.dp` `outlineVariant` (`#C4C8BE` at `0.55f` alpha) border instead of heavy drop shadows.
