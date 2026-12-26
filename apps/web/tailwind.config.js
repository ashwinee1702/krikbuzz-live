/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: { pitch: { 900: '#07110e', 800: '#0e1d18', 700: '#115740', 500: '#1f9d6b', 300: '#7ee0b4' } },
    },
  },
  plugins: [],
};
