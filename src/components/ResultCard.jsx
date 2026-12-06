import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import ShareButton from './ShareButton'
import TrackArtwork from './TrackArtwork'
import Icon from './Icon'
import Leaderboard from './Leaderboard'
import PuzzleStats from './PuzzleStats'
import CustomScoreboard from './CustomScoreboard'
import { ChallengeResult, GuessChallengeResult } from './Challenge'
import { hapticWinCelebration, hapticFailure } from '../lib/haptics'
import { resultAction } from '../lib/gameExit'
import { isTimedGame } from '../lib/games'
import { fmtTime } from '../lib/date'
import { readChallenge, readGuessChallenge, compareGuesses } from '../lib/challenge'
import { askForRating } from '../lib/review'
import './ResultCard.css'
import './ResultOverlay.css'

// A win throws more, further, in more colours. A loss still gets a burst, since
// the point is that the round ended, not that you were wrong, but a quieter one.
const WIN_SPARKS = 20
const LOSS_SPARKS = 10
// Far enough out to clear the card. A spark that dies behind the panel was
// never seen, and the panel is 440px across at its widest.
const WIN_SPREAD = 430
const LOSS_SPREAD = 330
// How long a fresh finish is on screen before the rating prompt may come up:
// the burst is over by then (its longest part ends near 1.7s), and the score
// has been seen.
const RATING_DELAY_MS = 2000
// How long the result takes to arrive: the bar under it has slid into place by
// 0.75s (resultBar in ResultOverlay.css). A tap outside the card before then
// was aimed at something else, so it doesn't close the result.
const SETTLE_MS = 800

/** Stable per-spark jitter, so a re-render mid-flight can't redirect any of them. */
function scatter(i, salt) {
  const x = Math.sin((i + 1) * salt) * 10000
  return x - Math.floor(x)
}

/**
 * The burst, as plain numbers the CSS can read off custom properties. Angles
 * are spread evenly around the circle and then nudged, rather than drawn at
 * random: left to chance, half a dozen sparks clump into one direction and the
 * burst comes out looking like a leak.
 */
function burstSparks(count, spread) {
  return Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * 360 + (scatter(i, 12.9898) - 0.5) * (300 / count),
    distance: Math.round(spread * (0.7 + scatter(i, 78.233) * 0.7)),
    size: (4 + scatter(i, 43.7585) * 5).toFixed(1),
    delay: (scatter(i, 91.123) * 0.17).toFixed(3),
    duration: (0.62 + scatter(i, 27.19) * 0.5).toFixed(2),
  }))
}

export default function ResultCard({
  correct, answer, artist, detail, emojiGrid,
  gameSlug, nextGame, artwork, children,
  puzzleDate, timeSeconds, attempts, showLeaderboard, justFinished,
  status: statusText, shareLine, points, maxPoints, rounds, maxGuesses, custom,
}) {
  const [searchParams] = useSearchParams()
  const action = resultAction(nextGame, searchParams)
  // A points game passes its rounds, { date, points, labels }, and One Bar
  // how many guesses it allows: their shares go out as challenge links, and a
  // challenge link they were opened from is answered here.
  const challenge = rounds
    ? readChallenge(searchParams, rounds.labels.length)
    : maxGuesses ? readGuessChallenge(searchParams, maxGuesses) : null
  const guesses = maxGuesses ? (correct ? attempts : 0) : null
  // Only a day played here in full can be sent on: points from another device
  // arrive as a total, with nothing song by song.
  const score = rounds
    ? (rounds.points.length === rounds.labels.length ? { points: rounds.points } : null)
    : guesses != null ? { guesses } : null
  const beatThem = challenge && (rounds ? (points ?? 0) > challenge.total : compareGuesses(guesses, challenge.guesses) > 0)
  const panelRef = useRef(null)
  const barRef = useRef(null)
  const openedAt = useRef(0)

  const timeLabel = isTimedGame(gameSlug) ? fmtTime(timeSeconds) : null
  // A points game says its score here instead: "Correct" means nothing on a
  // day that was partly right.
  const status = statusText || (correct ? 'Correct' : 'Not quite')

  // Opens itself on the finish that earned it. Coming back to a puzzle you
  // played days ago, a celebration you have already had would be in the way, so
  // the strip on the page is the whole of it until you ask for more.
  // A challenge link opened after the day was already played opens it too:
  // the comparison is what the link was for.
  const [open, setOpen] = useState(Boolean(justFinished) || Boolean(challenge))
  // And the burst is spent once it has played. Reopening gets the glow and the
  // panel, but not the fanfare a second time.
  const [celebrate, setCelebrate] = useState(Boolean(justFinished))

  const sparks = useMemo(
    () => burstSparks(correct ? WIN_SPARKS : LOSS_SPARKS, correct ? WIN_SPREAD : LOSS_SPREAD),
    [correct],
  )

  // Only on a fresh finish: revisiting a played puzzle shouldn't buzz again.
  // Beating the friend who sent the link is the bigger news, even on a day
  // that missed the win.
  useEffect(() => {
    if (!justFinished) return
    if (beatThem) hapticWinCelebration('challenge')
    else if (correct) hapticWinCelebration()
    else hapticFailure()
  }, [justFinished, correct])

  // A won day is the moment to ask for an App Store rating; lib/review decides
  // whether this one is. Leaving first, for the next game say, skips it.
  useEffect(() => {
    if (!justFinished) return
    const wait = setTimeout(() => askForRating({ won: correct, custom: Boolean(custom) }), RATING_DELAY_MS)
    return () => clearTimeout(wait)
  }, [justFinished, correct])

  // Before the browser can hand over another tap, so the first one after the
  // result appears is already measured against it.
  useLayoutEffect(() => {
    if (open) openedAt.current = performance.now()
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKey(e) { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    // The page behind is a finished puzzle; scrolling it under the result only
    // ever means the result moves when you meant to scroll the result.
    document.body.classList.add('result-open')
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('result-open')
    }
  }, [open])

  function close() {
    setOpen(false)
    setCelebrate(false)
  }

  // A tap outside the card closes it, but not one aimed at something else. A
  // quick second tap on "See how you did", or a tap at the next game while the
  // bar was still sliding up, landed here and closed the result, which left
  // the player on the puzzle they had just finished. So did a tap that only
  // just missed a button in the bar.
  function closeFromOutside(e) {
    if (performance.now() - openedAt.current < SETTLE_MS) return
    const bar = barRef.current?.getBoundingClientRect()
    if (bar && e.clientY >= bar.top) return
    close()
  }

  // The dialog is the whole overlay, so the bar pinned under the card counts as
  // part of it: a screen reader kept inside the card alone could never reach
  // Close or the next game.
  const overlay = (
    <div className="result-overlay" role="dialog" aria-modal="true" aria-label={`${status}. ${answer}`}>
      <div className="result-overlay__scrim" onClick={closeFromOutside} />

      <div
        className={`result-overlay__glow result-overlay__glow--${correct ? 'win' : 'loss'}`}
        aria-hidden="true"
      >
        <span className="result-overlay__ambient" />
        {celebrate && correct && <span className="result-overlay__rays" />}
        <span className="result-overlay__bloom" />
        <span className="result-overlay__bloom result-overlay__bloom--late" />
        {celebrate && (
          <>
            <span className="result-overlay__ring" />
            <span className="result-overlay__ring result-overlay__ring--late" />
            {sparks.map((spark, i) => (
              <span
                key={i}
                className="result-overlay__spark"
                style={{
                  '--a': `${spark.angle}deg`,
                  '--d': `${spark.distance}px`,
                  '--s': `${spark.size}px`,
                  '--delay': `${spark.delay}s`,
                  '--dur': `${spark.duration}s`,
                }}
              />
            ))}
          </>
        )}
      </div>

      <div ref={panelRef} className="result-overlay__panel" tabIndex={-1}>
        <div className={`result-card stagger-list${correct ? ' result-card--correct' : ''}`}>
          <div className="result-card__crest">
            <span
              className={`result-card__crest-halo${correct ? ' result-card__crest-halo--correct' : ''}`}
              aria-hidden="true"
            />
            <span className={`result-card__crest-mark${correct ? ' result-card__crest-mark--correct' : ''}`}>
              <Icon name={correct ? 'check' : 'x'} size={21} strokeWidth={2.75} />
            </span>
            <span className="result-card__crest-text">
              <span className={`result-card__crest-label${correct ? ' result-card__crest-label--correct' : ''}`}>
                {status}
              </span>
              {timeLabel && <span className="result-card__crest-time">{timeLabel}</span>}
            </span>
          </div>

          <div className={artwork ? 'result-card__answer-row' : undefined}>
            {artwork && (
              <TrackArtwork title={artwork.title} artist={artwork.artist} src={artwork.src} size="medium" />
            )}
            <div>
              <div className="result-card__answer">{answer}</div>
              {artist && <div className="result-card__artist">{artist}</div>}
            </div>
          </div>

          {detail && <div className="result-card__detail">{detail}</div>}

          {challenge && (rounds
            ? <ChallengeResult challenge={challenge} mine={rounds.points} total={points ?? 0} labels={rounds.labels} />
            : <GuessChallengeResult challenge={challenge} mine={guesses} />
          )}

          {children && <div className="result-card__extra">{children}</div>}

          {emojiGrid && <div className="result-card__emoji">{emojiGrid}</div>}

          {/* How you stand against everyone comes straight after your own
              result. A game a player made has its own board in place of the
              day's leaderboard and stats, which its plays never reach. */}
          {gameSlug && !custom && showLeaderboard !== false && (
            <Leaderboard
              gameSlug={gameSlug}
              puzzleDate={puzzleDate}
              mine={{ attempts, completed: correct, timeSeconds, points }}
            />
          )}

          {custom && showLeaderboard !== false && <CustomScoreboard custom={custom} />}

          {gameSlug && !custom && (
            <PuzzleStats
              gameSlug={gameSlug}
              puzzleDate={puzzleDate}
              attempts={attempts}
              timeSeconds={timeSeconds}
              correct={correct}
              points={points}
              maxPoints={maxPoints}
            />
          )}
        </div>
      </div>

      {/* Pinned to the bottom of the screen, under the thumb, however far the
          board scrolls. */}
      <div ref={barRef} className="result-overlay__bar">
        <div className="result-overlay__bar-row">
          <button type="button" className="result-overlay__close btn-press" onClick={close} aria-label="Close results">
            <Icon name="x" size={17} strokeWidth={2.25} />
          </button>
          <ShareButton
            emojiGrid={emojiGrid}
            gameSlug={gameSlug}
            correct={correct}
            attempts={attempts}
            timeSeconds={timeLabel ? timeSeconds : null}
            puzzleDate={rounds?.date || puzzleDate}
            resultLine={shareLine}
            score={score}
            total={points}
            answering={challenge}
            custom={custom}
          />
          {action && (
            <Link to={action.to} replace className="result-overlay__next btn-press">
              <span className="result-overlay__next-label">{action.label}</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Left on the page whether the overlay is up or not: closing the result
          shouldn't cost you the answer, and this is also the way back in. The
          next game sits beside it, so a closed result is never a dead end. */}
      <div className="result-stub-row">
        <button
          type="button"
          className={`result-stub btn-press${correct ? ' result-stub--correct' : ''}`}
          onClick={() => setOpen(true)}
        >
          <span className={`result-stub__mark${correct ? ' result-stub__mark--correct' : ''}`}>
            <Icon name={correct ? 'check' : 'x'} size={13} strokeWidth={2.75} />
          </span>
          <span className="result-stub__text">
            <span className="result-stub__status">
              {status}{timeLabel ? ` · ${timeLabel}` : ''}
            </span>
            <span className="result-stub__answer">{answer}</span>
          </span>
          <span className="result-stub__cta">
            <span>See results</span>
            <Icon name="chevronRight" size={13} strokeWidth={2.25} />
          </span>
        </button>
        {action?.onward && (
          <Link to={action.to} replace className="result-stub__next btn-press" aria-label={`Go on to ${action.name}`}>
            <span className="result-stub__next-label">{action.name}</span>
            <Icon name="chevronRight" size={14} strokeWidth={2.5} />
          </Link>
        )}
      </div>

      {open && createPortal(overlay, document.body)}
    </>
  )
}
