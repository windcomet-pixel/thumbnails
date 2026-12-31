import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ensureFontsLoaded, registerStoredFonts } from './lib/fonts'

void ensureFontsLoaded().then(() => registerStoredFonts())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
