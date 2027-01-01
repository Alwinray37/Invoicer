import { useCallback, useEffect, useState } from 'react'
import { getFunctionName } from 'convex/server'
import { ConvexError, convexToJson, jsonToConvex } from 'convex/values'

// Takes the place of `convex/react` in browser tests: the same hooks, talking
// to e2e/mock/server.ts.

const queries = new Set()
const answers = new Map()
const visitor = () => location.pathname.startsWith('/view/')

async function post(kind, ref, args = {}) {
  const response = await fetch('/__call', {
    method: 'POST',
    body: JSON.stringify({ kind, name: getFunctionName(ref), args: convexToJson(args), visitor: visitor() }),
  })
  const { value, error, expected } = await response.json()
  if (error !== undefined) throw expected ? new ConvexError(error) : new Error(error)
  return jsonToConvex(value)
}

export function useQuery(ref, args = {}) {
  const key = getFunctionName(ref) + JSON.stringify(args)
  const [, draw] = useState(0)
  useEffect(() => {
    let current = true
    const load = async () => {
      answers.set(key, await post('query', ref, args).then(value => ({ value }), error => ({ error })))
      if (current) draw(n => n + 1)
    }
    load()
    queries.add(load)
    return () => {
      current = false
      queries.delete(load)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const answer = answers.get(key)
  if (answer?.error) throw answer.error
  return answer?.value
}

const useCall = (kind, ref) => {
  const name = getFunctionName(ref)
  return useCallback(async args => {
    const value = await post(kind, ref, args)
    await Promise.all([...queries].map(load => load()))
    return value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, name])
}
export const useMutation = ref => useCall('mutation', ref)
export const useAction = ref => useCall('action', ref)
export const useConvexAuth = () => ({ isLoading: false, isAuthenticated: !location.pathname.startsWith('/auth') })
export class ConvexReactClient {}
export const ConvexProviderWithClerk = ({ children }) => children
