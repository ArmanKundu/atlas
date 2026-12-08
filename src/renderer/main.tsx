import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource/caveat/600.css'
import './styles/index.css'
import { startDataSync } from './lib/api'
import { App } from './shell/App'

// The screen helper's window is see-through: only what it draws covers the student's screen.
const buddy = window.location.hash.startsWith('#/buddy')
if (buddy) document.documentElement.classList.add('atlas-buddy')

// Quick capture, stickies and the timer pill are small see-through windows over other apps.
const floating = /^#\/(capture|sticky|pill|glow)/.test(window.location.hash)
if (floating) document.documentElement.classList.add('atlas-float')

// Rows and settings written in another window refresh this one.
startDataSync()

// A print view (exam PDF) is always plain white paper, whatever the app's theme: in a dark
// colour scheme Chromium paints the page margins dark, which printed as black borders.
const print = window.location.hash.startsWith('#/print')
if (print) document.documentElement.classList.add('atlas-print')

// The Mac app draws its sidebar on the system's translucent material.
if (
  !buddy &&
  !print &&
  !floating &&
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
