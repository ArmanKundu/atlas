// Prints an HTML file to an A4 PDF with Electron's Chromium: `electron html-to-pdf.cjs in.html out.pdf`.
// Used by stage-a.mjs to turn Word examiner reports (via macOS textutil) into PDFs it can read.
/* eslint-disable @typescript-eslint/no-require-imports -- Electron loads this file as CommonJS */
const { app, BrowserWindow } = require('electron')
const { writeFileSync } = require('node:fs')
const { pathToFileURL } = require('node:url')

const [input, output] = process.argv.slice(-2)
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false } })
  try {
    await win.loadURL(pathToFileURL(input).href)
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: false })
    writeFileSync(output, pdf)
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  }
  app.quit()
})
