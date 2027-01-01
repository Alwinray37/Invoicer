// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const clerk = vi.hoisted(() => ({ signIn: {} }))
vi.mock('@clerk/react', () => ({
  useSignIn: () => ({ signIn: clerk.signIn }),
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  useClerk: () => ({}),
}))
vi.mock('convex/react', () => ({ useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }) }))
import AuthPage from './AuthPage'

const fine = async () => ({ error: null })
const failed = code => async () => ({ error: { errors: [{ code, longMessage: `clerk: ${code}` }] } })

beforeEach(() => {
  clerk.signIn = { status: 'complete', create: vi.fn(fine), finalize: vi.fn(fine), reset: vi.fn(), emailCode: { sendCode: vi.fn(fine), verifyCode: vi.fn(fine) } }
})
afterEach(cleanup)

async function askForCode() {
  render(
    <MemoryRouter initialEntries={['/auth']}>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/auth/more" element="second step" />
      </Routes>
    </MemoryRouter>
  )
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@shop.example' } })
  fireEvent.click(screen.getByText('Email me a code'))
}
async function typeCode() {
  fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '482 913' } })
}

test('the emailed code signs someone in as soon as it is typed', async () => {
  await askForCode()
  await typeCode()
  await vi.waitFor(() => expect(clerk.signIn.finalize).toHaveBeenCalled())
  expect(clerk.signIn.create).toHaveBeenCalledWith({ identifier: 'new@shop.example' })
  expect(clerk.signIn.emailCode.verifyCode).toHaveBeenCalledWith({ code: '482913' })
})

test('an email without an account is told that Invoicer is invite-only', async () => {
  clerk.signIn.create = vi.fn(failed('form_identifier_not_found'))
  await askForCode()
  expect((await screen.findByRole('alert')).textContent).toContain('invite-only')
  expect(clerk.signIn.emailCode.sendCode).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Email').value).toBe('new@shop.example')
})

test('the sign-in page links to the privacy policy and terms', async () => {
  await askForCode()
  expect(screen.getByText('Privacy').getAttribute('href')).toBe('/privacy')
  expect(screen.getByText('Terms').getAttribute('href')).toBe('/terms')
})

test('a second sign-in step is not skipped', async () => {
  clerk.signIn.status = 'needs_second_factor'
  await askForCode()
  await typeCode()
  expect(await screen.findByText('second step')).toBeTruthy()
  expect(clerk.signIn.finalize).not.toHaveBeenCalled()
})

test('a wrong code says what to do, and codes cannot be asked for in a row', async () => {
  clerk.signIn.emailCode.verifyCode = vi.fn(failed('form_code_incorrect'))
  await askForCode()
  await typeCode()
  expect((await screen.findByRole('alert')).textContent).toContain("didn't match")
  expect(screen.getByText(/Send a new code in/).disabled).toBe(true)
})

test('an email that cannot be sent keeps the person on the first step', async () => {
  clerk.signIn.emailCode.sendCode = vi.fn(failed('rate_limited'))
  await askForCode()
  expect((await screen.findByRole('alert')).textContent).toBe('clerk: rate_limited')
  expect(screen.getByLabelText('Email').value).toBe('new@shop.example')
})
