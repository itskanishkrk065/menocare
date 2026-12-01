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
        'sage-accent': 'var(--accent-tertiary, #C4D4BE)',
        'sage-forest': 'var(--primary, #4D6B53)',
        ivory: 'var(--page-bg, #FAF5ED)',
        cream: 'var(--card-bg, #FFFDF9)',
        oat: 'var(--border-subtle, #E5DED2)',
        'oat-light': 'var(--surface-hover, #F1ECE2)',
        sage: 'var(--accent-secondary, #75896B)',
        'sage-dark': 'var(--primary, #4D6B53)',
        'sage-soft': 'var(--accent-soft, #E4EFE6)',
        teal: {
          DEFAULT: 'var(--accent-secondary, #527772)',
          dark: 'var(--primary, #3A5753)',
          soft: 'var(--accent-soft, #E8F1EF)',
          50: '#f0fdfa',
          100: '#ccfbf1',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
          900: '#134e4a',
        },
        charcoal: {
          DEFAULT: 'var(--text-primary, #302B27)',
          muted: 'var(--text-secondary, #5C5C57)',
          light: 'var(--text-muted, #6E6A63)',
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
      borderRadius: {
        'card': '1rem',
        '2xl': '1rem',
        '3xl': '1.25rem',
        '4xl': '1.5rem',
      },
      boxShadow: {
        'warm-sm': '0 1px 3px 0 rgba(46, 41, 36, 0.04)',
        'warm-md': '0 4px 16px -2px rgba(46, 41, 36, 0.06)',
        'warm-lg': '0 12px 32px -6px rgba(46, 41, 36, 0.08)',
      }
    },
  },
  plugins: [],
}
