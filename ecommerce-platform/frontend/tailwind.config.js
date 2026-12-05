/** Brand palette from the design brief. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#102A43', 50: '#F0F4F8', 100: '#D9E2EC', 200: '#BCCCDC', 300: '#9FB3C8', 400: '#829AB1', 500: '#627D98', 600: '#486581', 700: '#334E68', 800: '#243B53', 900: '#102A43' },
        navy: { DEFAULT: '#0B1F33', 950: '#0B1F33' },
        gold: { DEFAULT: '#D4AF37', 50: '#FBF6E3', 100: '#F6EBC1', 200: '#EFD98A', 300: '#E5C455', 400: '#D4AF37', 500: '#B8962B', 600: '#957722', 700: '#725A1A' },
        warm: { DEFAULT: '#F4F1EA', 100: '#FAF8F4', 200: '#F4F1EA', 300: '#E9E4D8' },
        ink: { DEFAULT: '#52606D', dark: '#1F2933' },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'], display: ['"Playfair Display"', 'Georgia', 'serif'] },
      boxShadow: { card: '0 1px 2px rgba(16,42,67,.06), 0 4px 14px rgba(16,42,67,.06)', pop: '0 12px 32px rgba(11,31,51,.18)' },
      keyframes: { shimmer: { '100%': { transform: 'translateX(100%)' } }, 'slide-in': { from: { transform: 'translateY(8px)', opacity: 0 }, to: { transform: 'none', opacity: 1 } } },
      animation: { shimmer: 'shimmer 1.4s infinite', 'slide-in': 'slide-in .2s ease-out' },
    },
  },
  plugins: [],
};
