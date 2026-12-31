/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // dark when the host sets data-theme="dark", or the OS is dark and the host hasn't forced light
  darkMode: ['variant', ['&:is([data-theme=dark] *)', '@media (prefers-color-scheme: dark) { &:not([data-theme=light] *) }']],
  theme: {
    // Closed scales: an off-grid class (p-3, text-sm) simply doesn't exist. 4px is for tight gaps; the rest are multiples of 8.
    spacing: { 0: '0', px: '1px', 1: '4px', ...Object.fromEntries([2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40, 72].map((n) => [n, `${n * 4}px`])) },
    fontSize: { 13: ['13px', '20px'], 16: ['16px', '24px'], 20: ['20px', '24px'], 32: ['32px', '40px'] },
    extend: { fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display: ['"Inter Tight"', 'Inter', 'sans-serif'] } },
  },
  plugins: [],
};
