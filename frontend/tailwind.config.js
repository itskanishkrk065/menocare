/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        serif: ['Newsreader', 'Georgia', 'serif'],
        sans: ['Figtree', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Stitch Warm Health Design System (Refined for Impeccable contrast >= 4.5:1)
        espresso: {
          DEFAULT: '#2E2925',
          surface: '#39332E',
          'surface-light': '#453E38',
          border: '#49413B',
          text: '#F5F1EA',
          muted: '#C5BDB4',
          'muted-dark': '#8E857C',
        },
        'sage-accent': 'var(--accent-tertiary, #6C9B91)',
        'sage-forest': 'var(--primary, #1E4D44)',
        ivory: 'var(--page-bg, #F7F6F2)',
        cream: 'var(--card-bg, #FFFFFF)',
        oat: 'var(--surface-secondary, #EFF2F0)',
        'oat-light': 'var(--surface-hover, #E6ECE9)',
        sage: 'var(--primary, #1E4D44)',
        'sage-dark': 'var(--primary, #1E4D44)',
        'sage-soft': 'var(--accent-soft, #E4F0EC)',
        teal: {
          DEFAULT: 'var(--accent-tertiary, #3D8277)',
          dark: 'var(--primary, #1E4D44)',
          soft: 'var(--accent-soft, #E4F0EC)',
          50: '#f0fdfa',
          100: '#ccfbf1',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
          900: '#134e4a',
        },
        charcoal: {
          DEFAULT: 'var(--text-primary, #1B2422)',
          muted: 'var(--text-secondary, #4B5B57)',
          light: 'var(--text-muted, #6C7D78)',
        },
        peach: {
          DEFAULT: 'var(--status-warning, #8C371D)',
          soft: 'var(--peach-fill, #FDF3EE)',
          container: 'var(--peach-fill, #F9ECE6)',
        },
        lavender: {
          DEFAULT: 'var(--lavender-strong, #654B7C)',
          soft: 'var(--lavender-fill, #F4F0F8)',
        },
        sand: {
          DEFAULT: 'var(--butter-strong, #B08E3E)',
          soft: 'var(--butter-fill, #FAF5E8)',
        },
        error: {
          DEFAULT: 'var(--status-error, #A64134)',
          container: 'var(--blush-fill, #FAEDE9)',
        },
        'outline-variant': 'var(--card-border, #E5DED2)',

        // Compatibility bindings
        background: "var(--background, #F5F1E9)",
        foreground: "var(--foreground, #2E2924)",
        card: {
          DEFAULT: "var(--card, #FAF8F3)",
          foreground: "var(--card-foreground, #2E2924)",
        },
        popover: {
          DEFAULT: "var(--popover, #FAF8F3)",
          foreground: "var(--popover-foreground, #2E2924)",
        },
        muted: {
          DEFAULT: "var(--muted, #F1ECE2)",
          foreground: "var(--muted-foreground, #544E45)",
        },
        border: "var(--border, #E2DBD0)",
        ring: "var(--ring, #4A5F43)",
      },
      borderColor: {
        DEFAULT: 'var(--border-hairline, rgba(27, 36, 34, 0.08))',
      },
      ringColor: {
        DEFAULT: 'var(--ring-soft, rgba(30, 77, 68, 0.35))',
      },
      borderRadius: {
        'control': '0.625rem',
        'card': '1rem',
        '2xl': '1rem',
        '3xl': '1.5rem',
        '4xl': '1.75rem',
      },
      boxShadow: {
        'warm-xs': '0 1px 2px 0 rgba(27, 36, 34, 0.04)',
        'warm-sm': '0 1px 3px 0 rgba(27, 36, 34, 0.05), 0 1px 2px -1px rgba(27, 36, 34, 0.03)',
        'warm-md': '0 4px 16px -2px rgba(27, 36, 34, 0.07), 0 2px 6px -2px rgba(27, 36, 34, 0.04)',
        'warm-lg': '0 12px 32px -6px rgba(27, 36, 34, 0.10), 0 4px 12px -4px rgba(27, 36, 34, 0.05)',
        'warm-xl': '0 20px 48px -12px rgba(27, 36, 34, 0.16), 0 8px 20px -6px rgba(27, 36, 34, 0.08)',
      }
    },
  },
  plugins: [],
}
