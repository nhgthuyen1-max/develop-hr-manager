import type { Config } from 'tailwindcss';

// Design token theo UI-SPEC mục 19.4 (font hệ thống, không CDN).
// Màu khai báo bằng biến CSS kênh RGB trong src/index.css để chuẩn bị cho chế độ tối.
const channel = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: channel('primary-50'),
          100: channel('primary-100'),
          200: channel('primary-200'),
          600: channel('primary-600'),
          700: channel('primary-700'),
          800: channel('primary-800'),
        },
        ink: {
          900: channel('ink-900'),
          700: channel('ink-700'),
          600: channel('ink-600'),
          500: channel('ink-500'),
          400: channel('ink-400'),
        },
        surface: { DEFAULT: channel('surface'), muted: channel('surface-muted') },
        canvas: channel('canvas'),
        line: { DEFAULT: channel('line'), strong: channel('line-strong') },
        danger: { 50: channel('danger-50'), 200: channel('danger-200'), 700: channel('danger-700') },
        success: { 50: channel('success-50'), 200: channel('success-200'), 700: channel('success-700') },
        warn: {
          50: channel('warn-50'),
          200: channel('warn-200'),
          500: channel('warn-500'),
          800: channel('warn-800'),
        },
        neutral: { chip: channel('neutral-chip') },
        sidebar: {
          DEFAULT: channel('sidebar'),
          hover: channel('sidebar-hover'),
          active: channel('sidebar-active'),
          text: channel('sidebar-text'),
          muted: channel('sidebar-muted'),
        },
      },
      fontFamily: {
        sans: ['"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', '"Helvetica Neue"', 'Arial', '"Noto Sans"', 'sans-serif'],
        mono: ['ui-monospace', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['13px', '18px'],
        base: ['14px', '20px'],
        md: ['15px', '22px'],
        lg: ['16px', '24px'],
        xl: ['18px', '26px'],
        '2xl': ['22px', '28px'],
        '3xl': ['28px', '34px'],
      },
      borderRadius: {
        DEFAULT: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
      },
      boxShadow: {
        sm: '0 1px 2px rgb(15 23 42 / 0.06)',
        DEFAULT: '0 1px 3px rgb(15 23 42 / 0.08), 0 1px 2px rgb(15 23 42 / 0.04)',
        md: '0 8px 24px rgb(15 23 42 / 0.12)',
        lg: '0 20px 48px rgb(15 23 42 / 0.20)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'slide-in-right': { from: { transform: 'translateX(8px)', opacity: '0' }, to: { transform: 'translateX(0)', opacity: '1' } },
        'toast-progress': { from: { transform: 'scaleX(1)' }, to: { transform: 'scaleX(0)' } },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'slide-in-right': 'slide-in-right 150ms ease-out',
        'toast-progress': 'toast-progress linear forwards',
      },
      zIndex: {
        sidebar: '20',
        topbar: '30',
        banner: '40',
        popover: '50',
        drawer: '55',
        modal: '60',
        toast: '70',
      },
    },
  },
  plugins: [],
} satisfies Config;
