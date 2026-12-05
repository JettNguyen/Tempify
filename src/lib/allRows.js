// Supabase hands back at most 1,000 rows a request, whatever the query asks
// for, and says nothing when it stops short. The puzzles table passed 1,000
// rows on 11/27/2026, so a read of the whole archive was about to start
// quietly losing whatever sorted last: Explore's newest days. Anything that
// reads a whole table, or a player's whole history, goes through here.

const PAGE = 1000

/**
 * Every row a query matches, a page at a time. `page(from, to)` builds the
 * query for rows from to to, both included, and has to:
 *   - ask for `{ count: 'exact' }` in its select, so the first page says how
 *     many rows there are and the rest can be asked for at once;
 *   - end its order with something unique, like `id`, or rows that tie can
 *     land on two pages or on none.
 * Resolves the way a query does, to { data, error }.
 */
export async function fetchAllRows(page, size = PAGE) {
  const first = await page(0, size - 1)
  if (first.error) return { data: null, error: first.error }
  const rows = first.data || []
  if (first.count == null) {
    return { data: null, error: new Error("fetchAllRows: the select needs { count: 'exact' }") }
  }
  // What the server gave, not what was asked for: if its cap is ever below
  // `size`, the pages step by the cap and still meet end to end.
  const step = rows.length
  if (step === 0 || step >= first.count) return { data: rows, error: null }

  const starts = []
  for (let at = step; at < first.count; at += step) starts.push(at)
  const rest = await Promise.all(starts.map((at) => page(at, at + step - 1)))
  const failed = rest.find((r) => r.error)
  if (failed) return { data: null, error: failed.error }
  return { data: rows.concat(...rest.map((r) => r.data || [])), error: null }
}
