import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { ClerkProvider, useAuth } from '@clerk/react'
import { useConvexAuth } from 'convex/react'
import { ConvexProviderWithClerk } from 'convex/react-clerk'
import { clerkPublishableKey, convex } from './lib/convex'
import './index.css'

import ErrorBoundary from './components/ErrorBoundary'
import AuthPage    from './pages/AuthPage'
import JobsPage    from './pages/JobsPage'
import JobDashboard from './pages/JobDashboard'
import InvoicePage from './pages/InvoicePage'

function PrivateRoute({ children }) {
  // Ask Convex, not Clerk: this only turns true once the backend has accepted
  // the login, so pages never run queries before they are allowed to.
  const { isLoading, isAuthenticated } = useConvexAuth()

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-ink border-t-transparent rounded-full animate-spin" />
    </div>
  )

  // Any route wrapped in PrivateRoute requires an authenticated user.
  return isAuthenticated ? children : <Navigate to="/auth" replace />
}

function App() {
  return (
    <ClerkProvider publishableKey={clerkPublishableKey} afterSignOutUrl={import.meta.env.BASE_URL}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
            {/* Public auth screen */}
            <Route path="/auth" element={<AuthPage />} />

            {/* Main app screens, only available after sign-in */}
            <Route path="/" element={<PrivateRoute><JobsPage /></PrivateRoute>} />
            <Route path="/jobs/:jobId" element={<PrivateRoute><JobDashboard /></PrivateRoute>} />
            <Route path="/jobs/:jobId/invoice/:invoiceId" element={<PrivateRoute><InvoicePage /></PrivateRoute>} />

            {/* Unknown URLs fall back to the jobs list */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ConvexProviderWithClerk>
    </ClerkProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  // StrictMode helps catch side effects during development.
  <React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>
)
