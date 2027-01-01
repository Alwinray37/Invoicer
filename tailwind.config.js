import containerQueries from '@tailwindcss/container-queries'

// The colors, fonts and corners are the user's own, so they are CSS variables.
// `src/lib/look.js` fills them in, and `convex/lib/look.ts` works them out.
const color = name => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-heading)'],
        body: ['var(--font-text)'],
      },
      colors: {
        ink: color('ink'),
        paper: color('paper'), // page background
        card: '#ffffff',
        accent: color('accent'), // the company's color
        'on-accent': color('on-accent'), // text on it
        'on-accent-button': color('on-accent-button'),
        'accent-ink': color('accent-ink'), // the accent as text on white
        button: color('button'),
        'on-button': color('on-button'),
        muted: color('muted'),
        border: color('border'),
        field: color('field'), // borders of inputs and buttons
        ready: color('ready'), // money that can be billed
        wait: color('wait'), // money that has been billed but not paid
        soft: color('soft'),
        danger: '#a8281c',
      },
      borderRadius: {
        btn: 'var(--round-btn)',
        field: 'var(--round-field)',
        card: 'var(--round-card)',
        tag: 'var(--round-tag)',
      },
    },
  },
  plugins: [containerQueries],
}
