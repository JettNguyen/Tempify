import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { OPEN_ITEMS, waitingOnJett } from '../lib/botStage'
import Icon from '../components/Icon'
import './Admin.css'

// Admin's three parts, one screen each, so none of them sits at the bottom of
// another's long scroll: the puzzle schedule, the Tempify bot, and the player
// counts with Premium given by hand. The bar stays at the top as the page
// scrolls (Admin.css), so another part is one tap away from anywhere.

const SECTIONS = [
  { to: '/admin', label: 'Puzzles', icon: 'calendar' },
  { to: '/admin/bot', label: 'Bot', icon: 'bell' },
  { to: '/admin/players', label: 'Players', icon: 'users' },
]

/** Whether the signed-in account is one of VITE_ADMIN_EMAIL's. */
export function useAdmin() {
  const { user, loading } = useAuth()
  const adminEmails = (import.meta.env.VITE_ADMIN_EMAIL || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean)
  const isAdmin = !loading && !!user && adminEmails.length > 0 && adminEmails.includes((user.email || '').trim().toLowerCase())
  return { loading, isAdmin }
}

/**
 * How many of the bot's cards are waiting on Jett, for the badge on Bot. The
 * bot page passes its own count, which moves as he answers; the other pages
 * look it up once.
 */
function useBotCount(given) {
  const [count, setCount] = useState(null)
  const lookUp = given === undefined

  useEffect(() => {
    if (!lookUp) return undefined
    let live = true
    supabase.from('agent_items').select('*').or(OPEN_ITEMS)
      .then(({ data, error }) => { if (live && !error) setCount(waitingOnJett(data || [])) })
    return () => { live = false }
  }, [lookUp])

  return lookUp ? count : given
}

export default function AdminTabs({ botCount }) {
  const count = useBotCount(botCount)

  return (
    <div className="admin-tabs">
      <nav className="admin-tabs__track" aria-label="Admin">
        {SECTIONS.map(s => (
          // Replace, like the app's own tabs: going from one part to another
          // isn't a trail to swipe back through.
          <NavLink key={s.to} to={s.to} end replace className="admin-tabs__tab btn-press">
            <Icon name={s.icon} size={14} />
            {s.label}
            {s.to === '/admin/bot' && count > 0 && (
              <span className="admin-tabs__badge">{count}</span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
