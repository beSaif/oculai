import { continueRender, delayRender, staticFile } from 'remotion'

const css = `
@font-face { font-family: 'Space Grotesk'; src: url('${staticFile('fonts/space-grotesk.woff2')}') format('woff2'); font-weight: 300 700; font-display: block; }
@font-face { font-family: 'JetBrains Mono'; src: url('${staticFile('fonts/jetbrains-mono.woff2')}') format('woff2'); font-weight: 100 800; font-display: block; }
@font-face { font-family: 'Archivo Black'; src: url('${staticFile('fonts/archivo-black.woff2')}') format('woff2'); font-weight: 400; font-display: block; }
`

if (typeof document !== 'undefined' && !document.getElementById('__pitch_fonts')) {
  const handle = delayRender('Loading local pitch fonts')
  const style = document.createElement('style')
  style.id = '__pitch_fonts'
  style.textContent = css
  document.head.appendChild(style)
  document.fonts.ready.then(() => continueRender(handle)).catch(() => continueRender(handle))
}
