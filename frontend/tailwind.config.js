/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      colors: {
        navy: {
          950: '#090F1E',
          900: '#0F172A',
          800: '#1E293B',
          700: '#1E3A5F',
          600: '#334155',
          500: '#475569',
        },
        brand: {
          50: '#F1F5F9',
          100: '#E2E8F0',
          200: '#CBD5E1',
          500: '#1E3A5F',
          600: '#0F172A',
          700: '#090F1E',
          800: '#090F1E',
          900: '#020617',
        },
      },
      backgroundOpacity: {
        8: '0.08',
        12: '0.12',
      },
      boxShadow: {
        'card': '0 1px 2px 0 rgb(15 23 42 / 0.05)',
        'card-md': '0 4px 10px -2px rgb(15 23 42 / 0.07), 0 2px 4px -2px rgb(15 23 42 / 0.04)',
        'sidebar': '1px 0 0 0 rgb(15 23 42 / 0.12)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 3s linear infinite',
      },
      gridTemplateColumns: {
        'sidebar': '248px 1fr',
        'sidebar-collapsed': '64px 1fr',
      },
    },
  },
  plugins: [],
}
