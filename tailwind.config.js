// Colours and lettering for the app. Run "npm run build:css" after changing classes in index.html or js/.
export default {
  darkMode: 'class',
  content: ['./index.html', './js/*.js'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Oswald', 'Impact', 'sans-serif'],
        sans: ['Atkinson Hyperlegible', 'system-ui', 'sans-serif']
      },
      colors: {
        parchment: '#F7F2E7',
        parchmentCard: '#FFFDF9',
        seaInk: '#111827',
        seaCard: '#1E293B',
        crimsonFlag: '#D92D20',
        saffronGold: '#EAB308',
        charcoalInk: '#1C1917'
      }
    }
  }
};
