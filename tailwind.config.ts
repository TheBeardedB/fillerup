import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Surfaces
        ink:   '#0c0c0f', // page background
        panel: '#111118', // cards, sheets
        line:  '#1e1e2e', // hairline borders
      },
      fontFamily: {
        display:   ['var(--font-display)', 'Impact', 'sans-serif'],
        condensed: ['var(--font-condensed)', 'Arial Narrow', 'sans-serif'],
        body:      ['var(--font-body)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
