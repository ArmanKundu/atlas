import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource/caveat/600.css'
import './styles/index.css'
import { App } from './shell/App'

// The screen helper's window is see-through: only what it draws covers the student's screen.
const buddy = window.location.hash.startsWith('#/buddy')
if (buddy) document.documentElement.classList.add('atlas-buddy')

// The Mac app draws its sidebar on the system's translucent material.
if (
  !buddy &&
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
