import type { Config } from "tailwindcss";

// Fuente única de color: neutros oscuros con superficies elevadas + un solo acento ámbar.
// Verdes/rojos/amarillos quedan solo para estados diminutos (badges/dots).
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Escala neutra (reemplaza slate por defecto): base #0B0C0E, tarjetas #16181D, hover #1C1F26
        slate: {
          50: '#F4F4F5',
          100: '#E4E4E7',
          200: '#D4D4D8',
          300: '#A1A1AA',
          400: '#8A8F98',
          500: '#6B7079',
          600: '#4B5059',
          700: '#1C1F26',
          800: '#16181D',
          900: '#111215',
          950: '#0B0C0E',
        },
        fiddo: {
          // Azul y turquesa históricos ya no son marca: se mapean a neutros (ver globals.css)
          blue: {
            DEFAULT: '#16181D',
            light: '#1C1F26',
            dark: '#0B0C0E',
          },
          // Acento único de marca
          orange: {
            DEFAULT: '#F59E0B',
            light: '#FBBF24',
            dark: '#D97706',
          },
          turquoise: {
            DEFAULT: '#F59E0B',
            light: '#FBBF24',
            dark: '#D97706',
          },
        },
      },
      fontFamily: {
        sans: ['var(--font-geist-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
