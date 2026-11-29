/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F8FAFC',
        surface: '#FFFFFF',
        navy: {
          50: '#F1F5F9',
          100: '#E2E8F0',
          700: '#1E3A5F',
          800: '#162940',
          900: '#0F1E33',
          950: '#0A1526',
        },
        accent: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
        },
        ink: {
          900: '#0F172A',
          700: '#334155',
          600: '#475569',
          500: '#64748B',
          400: '#94A3B8',
        },
        line: '#E6EBF2',
        success: { bg: '#ECFDF5', text: '#047857', solid: '#10B981' },
        warning: { bg: '#FFFBEB', text: '#B45309', solid: '#F59E0B' },
        danger: { bg: '#FEF2F2', text: '#B91C1C', solid: '#EF4444' },
        info: { bg: '#EFF6FF', text: '#1D4ED8', solid: '#3B82F6' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.04)',
        lift: '0 12px 32px rgba(15, 23, 42, 0.10)',
        sidebar: '8px 0 32px rgba(10, 21, 38, 0.18)',
      },
      borderRadius: {
        xl: '14px',
        '2xl': '18px',
      },
      keyframes: {
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
}
