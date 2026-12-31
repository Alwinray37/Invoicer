import { SignIn, useAuth, useClerk } from '@clerk/react'
import { useConvexAuth } from 'convex/react'
import { Navigate } from 'react-router-dom'

export default function AuthPage() {
  const { isSignedIn } = useAuth()
  const { signOut } = useClerk()
  const { isLoading, isAuthenticated } = useConvexAuth()

  if (isAuthenticated) return <Navigate to="/" replace />

  return (
    <div className="min-h-screen bg-paper flex items-center justify-center p-4">
      <div className="w-full max-w-sm animate-fade-up">
        {/* Logo */}
        <div className="mb-8">
          <div className="inline-flex items-center gap-2 mb-2">
            <div className="w-8 h-8 bg-ink rounded-lg flex items-center justify-center">
              <div className="w-3 h-3 bg-accent rounded-sm" />
            </div>
            <span className="font-display font-bold text-xl tracking-tight">Invoicer</span>
          </div>
          <p className="text-muted text-sm font-body">Track your hours and send invoices.</p>
        </div>

        {isSignedIn ? (
          isLoading ? (
            <div className="w-5 h-5 border-2 border-ink border-t-transparent rounded-full animate-spin" />
          ) : (
            // Clerk accepted the login but Convex did not. That is a setup
            // problem, so say so instead of bouncing between pages.
            <div className="card">
              <p className="text-sm mb-4">
                You're signed in, but the database didn't accept your login. Check that Clerk's
                Convex integration is on and that CLERK_JWT_ISSUER_DOMAIN matches your Clerk app.
              </p>
              <button onClick={() => signOut()} className="btn-secondary text-sm">Sign out</button>
            </div>
          )
        ) : (
          // Handles sign-in, sign-up, email codes, and password resets.
          // Hash routing keeps all of its steps on this one page.
          <SignIn
            routing="hash"
            withSignUp
            fallbackRedirectUrl={import.meta.env.BASE_URL}
            signUpFallbackRedirectUrl={import.meta.env.BASE_URL}
            appearance={{ variables: { colorPrimary: '#0e0e0e' } }}
          />
        )}
      </div>
    </div>
  )
}
