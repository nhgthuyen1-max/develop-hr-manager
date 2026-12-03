import type { Config } from 'tailwindcss';

// Design token theo UI-SPEC mục 3 (font hệ thống, không CDN).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { 50: '#EFF6FF', 600: '#2563EB', 700: '#1D4ED8' },
        ink: { 900: '#111827', 600: '#4B5563', 500: '#6B7280' },
        surface: '#FFFFFF',
        canvas: '#F3F4F6',
        line: { DEFAULT: '#D1D5DB', strong: '#9CA3AF' },
        danger: { 50: '#FEF2F2', 700: '#B91C1C' },
        success: { 50: '#F0FDF4', 700: '#15803D' },
        warn: { 50: '#FFFBEB', 500: '#F59E0B', 800: '#92400E' },
        sidebar: { DEFAULT: '#111827', active: '#1F2937', text: '#E5E7EB' },
      },
      fontFamily: {
        sans: ['"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', '"Helvetica Neue"', 'Arial', '"Noto Sans"', 'sans-serif'],
        mono: ['ui-monospace', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      fontSize: {
        xs: ['12px', '1.45'],
        sm: ['13px', '1.45'],
        base: ['14px', '1.45'],
        lg: ['16px', '1.45'],
        xl: ['20px', '1.45'],
        '2xl': ['24px', '1.45'],
      },
      zIndex: { sidebar: '20', topbar: '30', banner: '40', popover: '50', modal: '60', toast: '70' },
    },
  },
  plugins: [],
} satisfies Config;
