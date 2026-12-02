export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        cream: "var(--bg)",
        turmeric: "var(--turmeric)",
        terracotta: "var(--rust)",
        ink: "var(--ink)",
      },
      fontFamily: {
        display: ["Fraunces", "Noto Serif Devanagari", "serif"],
        sans: ["Inter", "Noto Sans Devanagari", "sans-serif"],
      },
    },
  },
};
