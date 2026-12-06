import { createApp } from 'vue'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-vue-next/dist/bootstrap-vue-next.css'
import 'bootstrap'
import { createBootstrap } from 'bootstrap-vue-next'
import App from './App.vue'
import { router } from './router'
import './style.css'

async function ensureMvpAdminSession() {
  try {
    const check = await fetch('/api/auth/dev/session-check', { credentials: 'include' })
    const data = check.ok ? ((await check.json()) as { isAdmin?: boolean }) : { isAdmin: false }
    if (!data.isAdmin) {
      await fetch('/api/auth/dev/quick-login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'me@example.org' }),
      })
    }
  } catch {
    // ignore in tests / offline
  }
}

ensureMvpAdminSession().finally(() => {
  const app = createApp(App)
  app.use(router)
  app.use(createBootstrap())
  app.mount('#app')
})
