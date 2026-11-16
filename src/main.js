import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { bootstrapSession, loadMe } from './store'
import { registerServiceWorker } from './lib/pwa'
import './styles/app.css'

async function start() {
  const logged = await loadMe()
  if (logged) await bootstrapSession()
  createApp(App).use(router).mount('#app')
  registerServiceWorker()
}

start()
