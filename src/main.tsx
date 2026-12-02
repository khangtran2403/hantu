import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'
import { startUpdates } from './update'
import { applyTheme, loadTheme } from './theme'
import { startAnalytics } from './track'
import { applyKana, loadKana } from './prefs'
import { startDrawings } from './Strokes'

applyTheme(loadTheme())  // before the first paint
applyKana(loadKana())

createRoot(document.getElementById('root')!).render(<App />)
startDrawings()  // before the updates: a new version downloads 10 MB, and the drawings are wanted first
startUpdates()
startAnalytics()
