// Preset compartido de Tailwind CSS con la paleta verde bosque, bordes redondeados y sombras de Klaveo
/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        surface: "var(--surface)",
        raised: "var(--raised)",
        border: "var(--border)",
        text: "var(--text)",
        muted: "var(--text-muted)",
        primary: {
          DEFAULT: "var(--primary)",
          hover: "var(--primary-hover)",
        },
        accent: "var(--accent)",
        danger: "var(--danger)",
        warning: "var(--warning)",
        info: "var(--info)",
      },
      borderRadius: {
        control: "var(--radius-control)",
        card: "var(--radius-card)",
        panel: "var(--radius-panel)",
        pill: "9999px",
      },
      boxShadow: {
        panel: "var(--shadow-panel)",
        elevated: "var(--shadow-elevated)",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
      fontSize: {
        caption: ["12px", { lineHeight: "1.4" }],
        compact: ["13px", { lineHeight: "1.45" }],
        body: ["14px", { lineHeight: "1.5" }],
        subtitle: ["16px", { lineHeight: "1.4" }],
        title: ["20px", { lineHeight: "1.25" }],
        heading: ["24px", { lineHeight: "1.25" }],
        display: ["32px", { lineHeight: "1.2" }],
      },
    },
  },
};
