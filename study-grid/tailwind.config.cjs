// Same theme as the original Study-Grid Pro (it used the Tailwind CDN); compiled ahead of time for offline use.
module.exports = {
  darkMode: 'class',
  content: ['./web/index.html', './web/app.js', './web/store.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'Hind Siliguri', 'sans-serif'] },
      colors: {
        sg: { bg: '#0B1020', secondary: '#111827', card: '#182235', blue: '#3B82F6', purple: '#8B5CF6', cyan: '#22D3EE', text: '#F8FAFC', muted: '#94A3B8', success: '#22C55E' }
      }
    }
  }
};
