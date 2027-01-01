import { useEffect, useId, useState } from 'react'
import { HandleSSOCallback, SignIn, SignUp, useAuth, useSignIn, useSignUp } from '@clerk/react'
import { useConvexAuth } from 'convex/react'
import { Navigate, useNavigate } from 'react-router-dom'
import { SignOutButton } from '../components/Layout'
import { Field, FormError, Mark, MoneyBar, Spinner } from '../components/ui'

const BASE = import.meta.env.BASE_URL
const WAIT = 30 // seconds before another code can be asked for

const codeOf = error => error?.errors?.[0]?.code ?? error?.code
const textOf = error => error?.errors?.[0]?.longMessage ?? error?.longMessage ?? 'Something went wrong. Please try again.'

function codeError(error) {
  const code = codeOf(error)
  if (code === 'form_code_incorrect') return "That code didn't match. Use the newest email, or send a new code."
  if (code === 'verification_expired') return 'That code has expired. Send a new one.'
  return textOf(error)
}

/** Clerk sometimes needs the browser to pass through its own address first. */
const goOn = navigate => ({ decorateUrl }) => {
  const url = decorateUrl(BASE)
  if (url.startsWith('http')) window.location.assign(url)
  else navigate('/auth', { replace: true }) // AuthPage moves on once the database agrees
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.87 2.69-6.62z" /><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z" /><path fill="#FBBC05" d="M3.96 10.71a5.4 5.4 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33z" /><path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" /></svg>
  )
}

const SAMPLE = { price: 1600, paid: 1600, awaiting: 0, ready: 0 }

function Frame({ children }) {
  return (
    <div className="min-h-screen flex">
      <main className="flex-1 min-w-0 px-5 pt-10 pb-6 md:p-12 flex flex-col md:items-center">
        <div className="w-full max-w-[420px] flex-1 flex flex-col gap-11 md:gap-8">
          <div className="flex items-center gap-2.5"><Mark size={34} /><span className="font-display font-bold text-[23px]">Invoicer</span></div>
          <div className="flex-1 flex flex-col md:justify-center gap-7 md:gap-8 md:pt-8 md:pb-20">{children}</div>
        </div>
      </main>
      {/* A sample invoice, only for looks. */}
      <div aria-hidden="true" className="hidden lg:block flex-1 relative overflow-hidden bg-accent text-ink">
        <div className="absolute left-[14%] top-[16%] w-[620px] h-[900px] px-12 pt-11 bg-white rounded-l-md flex flex-col gap-[30px]">
          <div className="flex flex-col gap-1.5"><span className="font-display font-bold text-[34px]">Invoice 1040</span><span className="text-[17px] text-muted">Northside Bakery</span></div>
          <div className="border-t-2 border-ink">
            {[['Menu and ordering page', '$1,100.00'], ['Set up card payments', '$500.00']].map(([work, amount]) => (
              <div key={work} className="flex justify-between gap-5 py-[17px] border-b border-border text-lg"><span>{work}</span><span className="font-semibold">{amount}</span></div>
            ))}
          </div>
          <div className="flex flex-col gap-3.5"><span className="money text-[64px]">$1,600.00</span><MoneyBar money={SAMPLE} height={22} /><span className="text-lg font-semibold">Paid December 22</span></div>
        </div>
      </div>
    </div>
  )
}

const BIG = 'w-full !min-h-[52px] !text-base'

export function SignInForm() {
  const { signIn } = useSignIn()
  const { signUp } = useSignUp()
  const { isLoaded } = useAuth()
  const navigate = useNavigate()
  const codeId = useId()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState('email')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)

  useEffect(() => {
    document.title = step === 'email' ? 'Sign in | Invoicer' : 'Check your email | Invoicer'
  }, [step])
  useEffect(() => {
    if (!wait) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  /** Runs one request at a time and always lets the user try again. */
  async function run(name, work) {
    if (busy) return
    setBusy(name)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(textOf(err))
    } finally {
      setBusy('')
    }
  }

  const withGoogle = () => run('google', async () => {
    const { error } = await signIn.sso({
      strategy: 'oauth_google',
      redirectUrl: `${window.location.origin}${BASE}`,
      redirectCallbackUrl: `${window.location.origin}${BASE}auth/callback`,
    })
    if (error) setError(textOf(error))
  })

  const askForCode = () => run('email', async () => {
    // The same answer whether or not there's an account, so this page can't
    // be used to find out who has one.
    const created = await signIn.create({ identifier: email.trim(), signUpIfMissing: true })
    const { error } = created.error ? created : await signIn.emailCode.sendCode()
    if (error) return setError(textOf(error))
    setCode('')
    setStep('code')
    setWait(WAIT)
  })

  const sendAgain = () => run('again', async () => {
    const { error } = await signIn.emailCode.sendCode()
    if (error) return setError(textOf(error))
    setCode('')
    setWait(WAIT)
  })

  const checkCode = value => run('code', async () => {
    const { error } = await signIn.emailCode.verifyCode({ code: value })
    if (error && (codeOf(error) === 'sign_up_if_missing_transfer' || signIn.isTransferable)) {
      // The email is new here, so the checked code opens an account instead.
      const created = await signUp.create({ transfer: true })
      if (created.error) return setError(textOf(created.error))
      if (signUp.status !== 'complete') return navigate('/auth/new')
      const done = await signUp.finalize({ navigate: goOn(navigate) })
      if (done.error) setError(textOf(done.error))
      return
    }
    if (error) return setError(codeError(error))
    if (signIn.status !== 'complete') return navigate('/auth/more') // such as a second step
    const done = await signIn.finalize({ navigate: goOn(navigate) })
    if (done.error) setError(textOf(done.error))
  })

  if (step === 'code') {
    return (
      <>
        <div className="flex flex-col gap-2.5">
          <h1 className="!text-[34px]">Check your email</h1>
          <p className="text-base text-muted [overflow-wrap:anywhere]">We sent a 6-digit code to <strong className="font-semibold text-ink">{email.trim()}</strong>.</p>
          <button type="button" className="link self-start" onClick={() => { signIn.reset(); setStep('email'); setError('') }}>Use a different email</button>
        </div>
        <form className="flex flex-col gap-[18px]" onSubmit={e => { e.preventDefault(); checkCode(code) }}>
          <div className="flex flex-col gap-2">
            <label htmlFor={codeId} className="text-sm font-semibold">Code</label>
            <input
              id={codeId} autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="The 6 digits from the email" maxLength={6}
              value={code} aria-invalid={Boolean(error)} aria-describedby={error ? `${codeId}e` : undefined}
              onChange={e => {
                const value = e.target.value.replace(/\D/g, '').slice(0, 6)
                setCode(value)
                if (value.length === 6 && value !== code) checkCode(value)
              }}
              className={`w-full h-[76px] rounded-field bg-white border-2 ${error ? 'border-danger' : 'border-ink'} pl-[0.35em] text-center text-[38px] font-semibold tracking-[0.35em]`}
            />
            <div id={`${codeId}e`}><FormError>{error}</FormError></div>
          </div>
          <button type="submit" disabled={Boolean(busy)} className={`btn-primary ${BIG}`}>{busy === 'code' ? 'Signing in…' : 'Sign in'}</button>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-muted">No email? Check your spam folder.</span>
            <button type="button" disabled={wait > 0 || Boolean(busy)} onClick={sendAgain} className="link min-h-[44px] font-semibold disabled:text-muted disabled:no-underline">{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}</button>
          </div>
        </form>
      </>
    )
  }
  return (
    <>
      <div className="flex flex-col gap-2.5">
        <h1 className="!text-[34px]">Sign in</h1>
        <p className="text-base text-muted">New to Invoicer? Start here too. We set up your account the first time.</p>
      </div>
      <form className="flex flex-col gap-[18px]" onSubmit={e => { e.preventDefault(); askForCode() }}>
        <button type="button" disabled={!isLoaded || Boolean(busy)} onClick={withGoogle} className={`btn-secondary gap-3 ${BIG}`}><GoogleIcon />Continue with Google</button>
        <div className="flex items-center gap-3.5 text-muted"><span className="flex-1 h-px bg-field" />or<span className="flex-1 h-px bg-field" /></div>
        <Field label="Email" type="email" required autoComplete="email" placeholder="you@yourbusiness.com" value={email} onChange={e => setEmail(e.target.value)} />
        <FormError>{error}</FormError>
        {/* Clerk puts its bot check here when it wants one. */}
        <div id="clerk-captcha" className="empty:hidden" />
        <button type="submit" disabled={!isLoaded || Boolean(busy)} className={`btn-primary ${BIG}`}>{busy === 'email' ? 'Sending…' : 'Email me a code'}</button>
      </form>
    </>
  )
}

const clerkLook = { variables: { colorPrimary: '#0e0e0e' } }

/** `step`: undefined for the form above, or one of the rarer steps Clerk handles itself. */
export default function AuthPage({ step }) {
  const { isSignedIn } = useAuth()
  const { isLoading, isAuthenticated } = useConvexAuth()
  const navigate = useNavigate()

  if (isAuthenticated) return <Navigate to="/" replace />
  if (isSignedIn) {
    if (isLoading) return <Frame><Spinner /></Frame>
    // Clerk accepted the login but Convex did not. That is a setup problem, so
    // say so instead of bouncing between pages.
    return (
      <Frame>
        <h1>Almost there</h1>
        <p>
          You're signed in, but the database didn't accept your login. Check that Clerk's
          Convex integration is on and that CLERK_JWT_ISSUER_DOMAIN matches your Clerk app.
        </p>
        <SignOutButton className="btn-secondary self-start" />
      </Frame>
    )
  }
  if (step === 'callback') {
    return (
      <Frame>
        <Spinner />
        <HandleSSOCallback
          navigateToApp={goOn(navigate)}
          navigateToSignIn={() => navigate('/auth/more')}
          navigateToSignUp={() => navigate('/auth/new')}
        />
      </Frame>
    )
  }
  if (step === 'more') return <Frame><SignIn routing="hash" withSignUp fallbackRedirectUrl={BASE} signUpFallbackRedirectUrl={BASE} appearance={clerkLook} /></Frame>
  if (step === 'new') return <Frame><SignUp routing="hash" fallbackRedirectUrl={BASE} signInUrl={`${BASE}auth`} appearance={clerkLook} /></Frame>
  return <Frame><SignInForm /></Frame>
}
