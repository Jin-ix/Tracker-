/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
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
          950: '#0B1220',
          900: '#17243A',
          800: '#1D2D47',
          700: '#24344D',
          600: '#334155',
          500: '#475569',
        },
        brand: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
          800: '#1E40AF',
          900: '#17243A',
        },
      },
      boxShadow: {
        'card': '0 1px 2px 0 rgb(23 32 51 / 0.04)',
        'card-md': '0 4px 12px -2px rgb(23 32 51 / 0.08), 0 2px 4px -2px rgb(23 32 51 / 0.04)',
        'sidebar': '1px 0 0 0 rgb(23 36 58 / 0.14)',
      },
      gridTemplateColumns: {
        'sidebar': '248px 1fr',
        'sidebar-collapsed': '64px 1fr',
      },
    },
  },
  plugins: [],
}
