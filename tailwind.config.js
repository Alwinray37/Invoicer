/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Syne', '"Trebuchet MS"', 'sans-serif'],
        body: ['"DM Sans"', '"Helvetica Neue"', 'Arial', 'sans-serif'],
      },
      colors: {
        ink: '#0e0e0e',
        paper: '#eef0ea', // page background
        card: '#ffffff',
        accent: '#c8f04a', // mostly means "money you can bill"
        muted: '#565a4e',
        border: '#d9dccf',
        field: '#b9beac', // borders of inputs and buttons
        wait: '#939c84', // money that has been billed but not paid
        soft: '#e4e8da',
        danger: '#a8281c',
      },
    },
  },
  plugins: [],
}
