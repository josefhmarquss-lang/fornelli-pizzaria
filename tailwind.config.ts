import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Paleta "pizzaria italiana": tons escuros, vermelho, creme e dourado.
        // Ajustável a qualquer momento pelo administrador/desenvolvedor.
        brand: {
          bg: '#1a1210',
          surface: '#241a17',
          surface2: '#2e211d',
          red: '#b3261e',
          redDark: '#7f1a15',
          cream: '#f7ede1',
          gold: '#d9a441',
          goldSoft: '#e9c98a',
          text: '#f3e9dd',
          muted: '#c9b8ab',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'serif'],
        sans: ['var(--font-sans)', 'sans-serif'],
      },
      boxShadow: {
        card: '0 8px 30px rgba(0,0,0,0.25)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
};

export default config;
