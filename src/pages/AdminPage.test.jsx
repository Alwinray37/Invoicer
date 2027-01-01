// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { getFunctionName } from 'convex/server'

const server = vi.hoisted(() => ({ admin: true, calls: [], answers: {} }))
vi.mock('convex/react', async () => {
  const { useCallback } = await import('react')
  const run = ref => {
    const name = getFunctionName(ref)
    return async args => {
      server.calls.push([name, args])
      return server.answers[name]
    }
  }
  return {
    useAction: ref => useCallback(args => run(ref)(args), [getFunctionName(ref)]),
    useQuery: ref => server.answers[getFunctionName(ref)],
  }
})
vi.mock('../lib/useBook', () => ({ useBook: () => ({ is_admin: server.admin, today: '2027-01-01' }) }))
import AdminPage from './AdminPage'

const sam = { id: 'user_sam', name: 'Sam', email: 'sam@shop.example', created_at: 1, last_active_at: null, suspended: false, admin: false }
const called = name => server.calls.filter(call => call[0] === name).map(call => call[1])
const show = () => render(<MemoryRouter><AdminPage /></MemoryRouter>)

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  server.admin = true
  server.calls = []
  server.answers = {
    'admin:health': { ready: true, email_ready: true, emails_sent: 2, emails_failed: 0 },
    'admin:activity': { accounts: 2, active: 1 },
    'admin:invitations': [],
    'admin:users': { total: 2, users: [sam, { ...sam, id: 'user_ray', name: 'Ray', email: 'ray@shop.example', admin: true }] },
    'admin:invite': { id: 'inv_1', email: 'new@shop.example', created_at: 1, url: 'https://clerk.example/ticket' },
    'admin:removeUser': null,
  }
})
afterEach(cleanup)

test('anyone else sees the not-found page, and nothing is asked of the server', () => {
  server.admin = false
  show()
  expect(screen.queryByText('Accounts')).toBeNull()
  expect(server.calls).toEqual([])
})

test('inviting gives a link to share', async () => {
  show()
  fireEvent.click(screen.getByText('Invite someone'))
  fireEvent.change(screen.getByLabelText('Their email'), { target: { value: 'new@shop.example' } })
  fireEvent.click(screen.getByText('Send invitation'))
  expect((await screen.findByLabelText('Link for new@shop.example')).value).toBe('https://clerk.example/ticket')
  expect(called('admin:invite')).toEqual([{ email: 'new@shop.example', send: true }])
  expect(called('admin:invitations')).toHaveLength(2)
})

test('deleting needs the right email typed, and admins have no buttons', async () => {
  show()
  fireEvent.click(await screen.findByLabelText('Delete sam@shop.example'))
  expect(screen.queryByLabelText('Delete ray@shop.example')).toBeNull()
  const dialog = within(screen.getByRole('dialog'))
  const type = value => fireEvent.change(dialog.getByLabelText(/to confirm/), { target: { value } })
  type('ray@shop.example')
  fireEvent.click(dialog.getByText('Delete for good'))
  expect((await dialog.findByRole('alert')).textContent).toContain("doesn't match")
  expect(called('admin:removeUser')).toEqual([])
  type('sam@shop.example')
  fireEvent.click(dialog.getByText('Delete for good'))
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(called('admin:removeUser')).toEqual([{ id: 'user_sam' }])
})

test('without the Clerk key it says what to run', () => {
  server.answers['admin:health'].ready = false
  show()
  expect(screen.getByText(/env set CLERK_SECRET_KEY --prod/)).toBeTruthy()
})
