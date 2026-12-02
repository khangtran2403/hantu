import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'
import { startUpdates } from './update'
import { applyTheme, loadTheme } from './theme'
import { startAnalytics } from './track'
import { applyKana, loadKana } from './prefs'

applyTheme(loadTheme())  // before the first paint
applyKana(loadKana())

createRoot(document.getElementById('root')!).render(<App />)
startUpdates()
startAnalytics()
