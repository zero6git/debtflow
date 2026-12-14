/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // dark when the host sets data-theme="dark", or the OS is dark and the host hasn't forced light
  darkMode: ['variant', ['&:is([data-theme=dark] *)', '@media (prefers-color-scheme: dark) { &:not([data-theme=light] *) }']],
  theme: { extend: { fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display: ['"Inter Tight"', 'Inter', 'sans-serif'] } } },
  plugins: [],
};
