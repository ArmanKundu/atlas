import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource/caveat/600.css'
import './styles/index.css'
import { App } from './shell/App'

// The Mac app draws its sidebar on the system's translucent material.
if (
  window.atlas?.platform === 'darwin' &&
  !document.documentElement.classList.contains('atlas-phone')
)
  document.documentElement.classList.add('atlas-vibrant')

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
