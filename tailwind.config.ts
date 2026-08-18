import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        // Body text is Thai. JetBrains Mono has no Thai coverage, so the browser was already
        // falling back per-character — Latin/digits monospace, Thai proportional, two rhythms in
        // one sentence. Leading with Noto Sans Thai makes that one rhythm; `font-mono` stays
        // opt-in for the places that genuinely need fixed advance (ids, prompts, numeric columns).
        sans: ["Noto Sans Thai", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      fontSize: {
        // 11px floor. Below it Thai loses its tone marks and vowels entirely — the old scale went
        // down to 6px. Each step carries a line-height tall enough for stacked Thai diacritics
        // (~1.5), which the bare Tailwind defaults are not at these sizes.
        "2xs": ["0.6875rem", { lineHeight: "1.45" }],   // 11px — dense labels, badges
        xs:    ["0.75rem",   { lineHeight: "1.5" }],    // 12px — secondary text
        body:  ["0.8125rem", { lineHeight: "1.55" }],   // 13px — the WORKING text size (design.md):
                                                        // card content, buttons, inputs. 11px/12px
                                                        // are for metadata, not for what users read.
        sm:    ["0.875rem",  { lineHeight: "1.55" }],   // 14px — body
        base:  ["1rem",      { lineHeight: "1.6" }],    // 16px
        lg:    ["1.125rem",  { lineHeight: "1.5" }],
        xl:    ["1.25rem",   { lineHeight: "1.45" }],
        "2xl": ["1.5rem",    { lineHeight: "1.35" }],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // Status + structure — see index.css. These four meanings existed as raw amber/emerald/
        // blue/purple classes long before they were tokens; naming them is what lets them follow
        // the theme instead of needing a hand-written dark: override at every site.
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        structure: {
          DEFAULT: "hsl(var(--structure))",
          foreground: "hsl(var(--structure-foreground))",
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
} satisfies Config;
