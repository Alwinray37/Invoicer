import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { useConvexAuth } from 'convex/react'
import Layout from './components/Layout'
import { Spinner } from './components/ui'
import { useOnline } from './lib/pwa'
import AuthPage from './pages/AuthPage'
import ClientPage from './pages/ClientPage'
import ClientsPage from './pages/ClientsPage'
import InvoicePage from './pages/InvoicePage'
import InvoicesPage from './pages/InvoicesPage'
import JobPage from './pages/JobPage'
import JobsPage from './pages/JobsPage'
import LegalPage from './pages/LegalPage'
import LogPage from './pages/LogPage'
import NotFound from './pages/NotFound'
import TodayPage from './pages/TodayPage'

const load = (file, name) => lazy(() => file().then(module => ({ default: module[name] })))
const invoiceEditor = () => import('./pages/InvoiceEditor')
const estimateEditor = () => import('./pages/EstimateEditor')
const NewInvoicePage = load(invoiceEditor, 'NewInvoicePage')
const EditInvoicePage = load(invoiceEditor, 'EditInvoicePage')
const NewEstimatePage = load(estimateEditor, 'NewEstimatePage')
const EditEstimatePage = load(estimateEditor, 'EditEstimatePage')
const AdminPage = lazy(() => import('./pages/AdminPage'))
const EstimatePage = lazy(() => import('./pages/EstimatePage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const LookPage = lazy(() => import('./pages/LookPage'))
const DevicePage = lazy(() => import('./pages/DevicePage'))
const SharedPage = lazy(() => import('./pages/SharedPage'))

function PrivateRoute({ children }) {
  // Ask Convex, not Clerk: this only turns true once the backend has accepted
  // the login, so pages never run queries before they are allowed to.
  const { isLoading, isAuthenticated } = useConvexAuth()
  if (isLoading) return <Spinner full />
  return isAuthenticated ? children : <Navigate to="/auth" replace />
}

/** Invoices used to live under their job. Old bookmarks still work. */
function OldInvoiceLink() {
  return <Navigate to={`/invoices/${useParams().invoiceId}`} replace />
}

export default function App() {
  const online = useOnline()
  return (
    <>
    {!online && <p role="status" className="fixed z-30 top-0 inset-x-0 bg-ink text-white text-center text-sm font-semibold px-4 pb-2 pt-[max(8px,env(safe-area-inset-top))]">You're offline. Invoicer catches up when you're back.</p>}
    <Routes>
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/auth/callback" element={<AuthPage step="callback" />} />
      <Route path="/auth/more" element={<AuthPage step="more" />} />
      <Route path="/auth/new" element={<AuthPage step="new" />} />
      <Route path="/privacy" element={<LegalPage page="privacy" />} />
      <Route path="/terms" element={<LegalPage page="terms" />} />
      {/* What a client sees. Works without signing in. */}
      <Route path="/view/:token" element={<Suspense fallback={<Spinner full />}><SharedPage /></Suspense>} />

      <Route element={<PrivateRoute><Layout /></PrivateRoute>}>
        <Route path="/" element={<TodayPage />} />
        <Route path="/log" element={<LogPage />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/jobs/:jobId" element={<JobPage />} />
        <Route path="/jobs/:jobId/invoice/:invoiceId" element={<OldInvoiceLink />} />
        <Route path="/clients" element={<ClientsPage />} />
        <Route path="/clients/:clientId" element={<ClientPage />} />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route path="/invoices/new" element={<NewInvoicePage />} />
        <Route path="/invoices/:invoiceId" element={<InvoicePage />} />
        <Route path="/invoices/:invoiceId/edit" element={<EditInvoicePage />} />
        <Route path="/estimates/new" element={<NewEstimatePage />} />
        <Route path="/estimates/:estimateId" element={<EstimatePage />} />
        <Route path="/estimates/:estimateId/edit" element={<EditEstimatePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/look" element={<LookPage />} />
        <Route path="/settings/app" element={<DevicePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </>
  )
}
