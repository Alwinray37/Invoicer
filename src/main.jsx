import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ClerkProvider, useAuth } from '@clerk/react'
import { ConvexProviderWithClerk } from 'convex/react-clerk'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { clerkPublishableKey, convex } from './lib/convex'
import './index.css'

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
