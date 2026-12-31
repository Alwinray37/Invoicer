// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ConvexError } from 'convex/values'
import ErrorBoundary from './ErrorBoundary'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderCrash(error) {
  vi.spyOn(console, 'error').mockImplementation(() => {}) // React logs caught errors
  window.addEventListener('error', (event) => event.preventDefault())
  const Broken = () => { throw error }
  render(<ErrorBoundary><Broken /></ErrorBoundary>)
}

test('a working page is shown as it is', () => {
  render(<ErrorBoundary><p>Jobs</p></ErrorBoundary>)
  expect(screen.getByText('Jobs')).toBeTruthy()
})

test('a crash shows a way to recover and hides the technical details', () => {
  renderCrash(new Error('secret stack detail'))
  expect(screen.getByRole('alert').textContent).toContain('Something went wrong')
  expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy()
  expect(screen.queryByText(/secret stack detail/)).toBeNull()
})

test('messages written for people are shown', () => {
  renderCrash(new ConvexError('Please sign in again.'))
  expect(screen.getByRole('alert').textContent).toContain('Please sign in again.')
})
