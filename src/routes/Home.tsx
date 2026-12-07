import { ArchiveArrowDown, ArchiveArrowUp, ArrowRight, ChevronDown, Ellipsis } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import heroScale from '../assets/balance-scale-hero.svg'
import Nav from '../components/Nav'
import TeamPile, { PILE_BASE, PILE_TAPER } from '../components/TeamPile'
import { useAuth } from '../lib/auth'
import { formatHours } from '../lib/format'
import { loadHome, setArchived, type HomeProject } from '../lib/home'
import { fitUnit } from '../lib/pitLayout'
import styles from './Home.module.css'

const PILE_W = 300
const PILE_H = 130

/** ⋯ button on a project card with one action: Archive (or Un-archive). */
function CardMenu({ name, archived, onToggle }: { name: string; archived: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div className={styles.cardMenu} ref={box}>
      <button
        type="button"
        className={styles.menuButton}
        aria-label={`More for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Ellipsis size={20} strokeWidth={1.7} />
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              setOpen(false)
              onToggle()
            }}
          >
            {archived ? <ArchiveArrowUp size={18} strokeWidth={1.7} aria-hidden /> : <ArchiveArrowDown size={18} strokeWidth={1.7} aria-hidden />}
            {archived ? 'Un-archive' : 'Archive'}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Figma "Home · Option A · Scale": decorative scale, one card per project with a combined pile.
 * Archiving is personal (decided 12/7): archived projects move to a collapsed "Archived (N)" section.
 */
export default function Home() {
  const { profile } = useAuth()
  const [projects, setProjects] = useState<HomeProject[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const me = profile?.id

  useEffect(() => {
    if (me == null) return
    loadHome(me)
      .then(setProjects)
      .catch((e: Error) => setError(e.message))
  }, [me])

  async function toggleArchived(p: HomeProject) {
    const next = !p.archived
    setError(null)
    setProjects((ps) => ps?.map((x) => (x.id === p.id ? { ...x, archived: next } : x)) ?? ps)
    try {
      await setArchived(p.id, next)
    } catch (e) {
      setProjects((ps) => ps?.map((x) => (x.id === p.id ? { ...x, archived: p.archived } : x)) ?? ps)
      setError(`Couldn’t ${next ? 'archive' : 'un-archive'} “${p.name}”: ${(e as Error).message}`)
    }
  }

  const active = projects?.filter((p) => !p.archived) ?? []
  const archived = projects?.filter((p) => p.archived) ?? []

  // One stone scale for every card, so piles are comparable across projects.
  const unit = projects
    ? fitUnit(projects.map((p) => p.pile), { width: PILE_W * PILE_BASE, height: PILE_H - 9, max: 34, taper: PILE_TAPER })
    : 34

  const card = (p: HomeProject) => (
    <div key={p.id} className={`${styles.cardWrap} ${p.archived ? styles.archivedCard : ''}`}>
      <Link to={`/p/${p.id}`} className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.name}>{p.name}</h2>
          <p className={styles.meta}>
            {p.teamSize} {p.teamSize === 1 ? 'person' : 'people'} · {formatHours(p.hoursWorked)} worked
            {p.collecting && ' · check-in open'}
          </p>
        </div>
        <TeamPile
          stones={p.pile}
          unit={unit}
          width={PILE_W}
          height={PILE_H}
          grey={p.collecting}
          emptyText="Stones appear here after your first reveal."
        />
        <div className={styles.footer}>
          <div className={styles.avatars} aria-label={p.members.map((m) => m.name).join(', ')}>
            {p.members.slice(0, 6).map((m) => (
              <span key={m.id} title={m.name}>
                {m.name.charAt(0).toUpperCase()}
              </span>
            ))}
          </div>
          <ArrowRight size={18} strokeWidth={1.7} aria-hidden />
        </div>
      </Link>
      <CardMenu name={p.name} archived={p.archived} onToggle={() => toggleArchived(p)} />
    </div>
  )

  return (
    <>
      <Nav viewerName={profile?.name ?? undefined} />
      <main className={styles.main}>
        <h1 className={styles.title}>Projects</h1>
        <img className={styles.hero} src={heroScale} width={1050} height={298} alt="" />

        {error && <p className={styles.status}>{projects ? error : `Couldn’t load your projects: ${error}`}</p>}
        {!projects && !error && <p className={styles.status}>Loading…</p>}

        {projects && (
          <div className={styles.grid}>
            {active.map((p) => card(p))}

            <section className={styles.add}>
              <h2 className={styles.name}>Add project</h2>
              <div className={styles.addActions}>
                <Link to="/new" className={styles.primary}>
                  Create new project
                </Link>
                <Link to="/join" className={styles.secondary}>
                  Join with code
                </Link>
              </div>
            </section>
          </div>
        )}

        {archived.length > 0 && (
          <section className={styles.archived} aria-label="Archived projects">
            <button
              type="button"
              className={styles.archivedToggle}
              aria-expanded={showArchived}
              onClick={() => setShowArchived((v) => !v)}
            >
              Archived ({archived.length})
              <ChevronDown size={18} strokeWidth={1.7} className={showArchived ? styles.flip : ''} aria-hidden />
            </button>
            {showArchived && (
              <>
                <p className={styles.archivedNote}>Only hidden for you. Your teammates still see these projects.</p>
                <div className={styles.grid}>{archived.map((p) => card(p))}</div>
              </>
            )}
          </section>
        )}
      </main>
    </>
  )
}
