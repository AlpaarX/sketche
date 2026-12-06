import './assets/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import { textFont } from './drawing.js'

document.fonts.load(textFont).catch(() => {}).finally(() => createApp(App).mount('#app'))
