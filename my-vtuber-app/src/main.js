import { createApp } from 'vue'
import App from './App.vue'

const app = createApp(App)
app.mount('#app')

window.addEventListener('error', (event) => {
    console.error('Global error:', event.message, event.filename, event.lineno);
});
