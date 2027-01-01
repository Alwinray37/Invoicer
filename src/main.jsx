import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ClerkProvider, useAuth } from '@clerk/react'
import { ConvexProviderWithClerk } from 'convex/react-clerk'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { clerkPublishableKey, convex } from './lib/convex'
import { startLook } from './lib/look'
import { listenForInstall } from './lib/pwa'
import './index.css'

startLook()
listenForInstall()
// After an update, a page left open asks for files that are gone. Loading it again fixes that.
window.addEventListener('vite:preloadError', event => {
  const last = Number(sessionStorage.getItem('reloaded'))
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('reloaded', String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  // StrictMode helps catch side effects during development.
  <React.StrictMode>
    <ErrorBoundary>
      <ClerkProvider publishableKey={clerkPublishableKey} afterSignOutUrl={import.meta.env.BASE_URL}>
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <App />
          </BrowserRouter>
        </ConvexProviderWithClerk>
      </ClerkProvider>
    </ErrorBoundary>
  </React.StrictMode>
)
