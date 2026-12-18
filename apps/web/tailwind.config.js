/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui"] },
      colors: {
        ink: { 950: "#101828", 900: "#182230", 800: "#263445" },
        brand: { 50: "#eef4ff", 100: "#dce8ff", 300: "#91adf2", 400: "#6688e8", 500: "#4169e1", 600: "#3157c8", 700: "#2848a8" }
      },
      boxShadow: { soft: "0 8px 30px rgba(16, 24, 40, .05)" }
    }
  },
  plugins: []
};
