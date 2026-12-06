import { describe, it, expect } from 'vitest'
import { fetchAllRows } from './allRows.js'

// A table behind a server that returns at most `cap` rows a request, the way
// Supabase stops at 1,000 whatever the query asks for.
function table(n, { cap = 1000, count = true, failAt = null } = {}) {
  const rows = Array.from({ length: n }, (_, i) => ({ id: i }))
  const asked = []
  const page = async (from, to) => {
    asked.push([from, to])
    if (from === failAt) return { data: null, error: new Error('boom'), count: null }
    return { data: rows.slice(from, Math.min(to + 1, from + cap)), error: null, count: count ? n : null }
  }
  return { page, asked }
}

describe('reading every row past the cap', () => {
  it('reads one page when everything fits', async () => {
    const t = table(40)
    const { data, error } = await fetchAllRows(t.page)
    expect(error).toBeNull()
    expect(data).toHaveLength(40)
    expect(t.asked).toEqual([[0, 999]])
  })

  it('reads all 1,155 rows, not the first 1,000', async () => {
    const t = table(1155)
    const { data } = await fetchAllRows(t.page)
    expect(data.map((r) => r.id)).toEqual(Array.from({ length: 1155 }, (_, i) => i))
    expect(t.asked).toEqual([[0, 999], [1000, 1999]])
  })

  it('steps by what the server gave when its cap is lower than the page', async () => {
    const t = table(25, { cap: 10 })
    const { data } = await fetchAllRows(t.page)
    expect(data.map((r) => r.id)).toEqual(Array.from({ length: 25 }, (_, i) => i))
    expect(t.asked).toEqual([[0, 999], [10, 19], [20, 29]])
  })

  it('reads exactly a full page without asking for another', async () => {
    const t = table(1000)
    const { data } = await fetchAllRows(t.page)
    expect(data).toHaveLength(1000)
    expect(t.asked).toHaveLength(1)
  })

  it('handles an empty table', async () => {
    const { data, error } = await fetchAllRows(table(0).page)
    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('passes on an error from any page rather than a short list', async () => {
    const first = await fetchAllRows(table(1500, { failAt: 0 }).page)
    expect(first.data).toBeNull()
    expect(first.error.message).toBe('boom')
    const later = await fetchAllRows(table(2500, { failAt: 2000 }).page)
    expect(later.data).toBeNull()
    expect(later.error.message).toBe('boom')
  })

  it('refuses a query that left out the count, since it could not tell it was short', async () => {
    const { data, error } = await fetchAllRows(table(1155, { count: false }).page)
    expect(data).toBeNull()
    expect(error.message).toMatch(/count: 'exact'/)
  })
})
