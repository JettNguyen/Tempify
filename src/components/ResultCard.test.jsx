// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

// The parts that reach the database or the phone. What's left is the overlay
// and the strip on the page.
vi.mock('./ShareButton', () => ({ default: () => null }))
vi.mock('./Leaderboard', () => ({ default: () => null }))
vi.mock('./PuzzleStats', () => ({ default: () => null }))
vi.mock('./CustomScoreboard', () => ({ default: () => null }))
vi.mock('../lib/haptics', () => ({ hapticWinCelebration: () => {}, hapticFailure: () => {} }))
vi.mock('../lib/review', () => ({ askForRating: () => {} }))

import ResultCard from './ResultCard'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let now

// The bar's top edge, as the screen would lay it out: jsdom lays nothing out.
const BAR_TOP = 700

async function render(props = {}) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/game/era']}>
        <ResultCard
          justFinished
          correct
          answer="Closest call: Creep"
          gameSlug="era"
          puzzleDate="2026-12-05"
          nextGame={{ path: '/game/cover-or-not', label: 'Cover or Not' }}
          {...props}
        />
      </MemoryRouter>,
    )
  })
}

const overlay = () => document.querySelector('.result-overlay')

async function tapOutside(y) {
  await act(async () => {
    document.querySelector('.result-overlay__scrim')
      .dispatchEvent(new MouseEvent('click', { bubbles: true, clientY: y }))
  })
}

beforeEach(() => {
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    const top = this.classList.contains('result-overlay__bar') ? BAR_TOP : 0
    return { top, bottom: 800, left: 0, right: 400, width: 400, height: 800 - top, x: 0, y: top }
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

describe('tapping outside the result', () => {
  it('leaves it open while it is still arriving', async () => {
    await render()
    now += 300
    await tapOutside(400)
    expect(overlay()).not.toBeNull()
  })

  it('closes it once it has arrived', async () => {
    await render()
    now += 900
    await tapOutside(400)
    expect(overlay()).toBeNull()
  })

  it('leaves it open when the tap just misses a button in the bar', async () => {
    await render()
    now += 900
    await tapOutside(BAR_TOP + 10)
    expect(overlay()).not.toBeNull()
  })
})

describe('the finished page', () => {
  it('offers the next game beside the strip', async () => {
    await render()
    const next = container.querySelector('.result-stub__next')
    expect(next.getAttribute('href')).toBe('/game/cover-or-not')
    expect(next.textContent).toBe('Cover or Not')
  })

  it('keeps an archive day on its date', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/game/era?date=2026-11-02']}>
          <ResultCard correct answer="x" gameSlug="era" nextGame={{ path: '/game/cover-or-not', label: 'Cover or Not' }} />
        </MemoryRouter>,
      )
    })
    expect(container.querySelector('.result-stub__next').getAttribute('href')).toBe('/game/cover-or-not?date=2026-11-02')
  })

  it('leaves it off at the end of the day, where Back already goes', async () => {
    await render({ nextGame: { path: '/', label: 'Back to games' } })
    expect(container.querySelector('.result-stub__next')).toBeNull()
  })
})
