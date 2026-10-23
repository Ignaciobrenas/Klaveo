// Configuracion de Tailwind CSS extendiendo el preset verde bosque de Klaveo
const preset = require("@klaveo/config/tailwind.preset.cjs");

/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [preset],
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}",
  ],
};
