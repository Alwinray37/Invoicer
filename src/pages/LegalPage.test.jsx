// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import LegalPage, { CONTACT } from './LegalPage'

afterEach(cleanup)
const show = page => render(<MemoryRouter><LegalPage page={page} /></MemoryRouter>)

test('the privacy policy names every company that handles data, and who to contact', () => {
  show('privacy')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Privacy policy')
  for (const name of ['Convex', 'Clerk', 'GitHub', 'Google', 'Resend']) {
    expect(document.body.textContent, name).toContain(name)
  }
  expect(screen.getAllByText(CONTACT)[0].getAttribute('href')).toBe(`mailto:${CONTACT}`)
  expect(document.title).toBe('Privacy policy | Invoicer')
})

test('the terms link back to the privacy policy', () => {
  show('terms')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Terms of use')
  expect(screen.getByText('Privacy policy').getAttribute('href')).toBe('/privacy')
})
