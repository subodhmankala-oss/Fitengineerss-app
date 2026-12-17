import './BottomIsland.css';

// `duo` shapes get a light fill while their tab is open.
// Home was dropped on 2026-12-17: its Muscles sub-tab became the Muscle tab
// (the first tab, where the app opens) and Daily/Weekly/Monthly the Progress
// tab.
const CLIENT_TABS = [
  {
    id: 'muscle',
    label: 'Muscle',
    icon: (
      <>
        {/* Front torso, chest picked out in red (the user's reference icon). */}
        <path className="duo" d="M3.6 9.2Q3.9 5.6 8.4 4.8q3.6 1.6 7.2 0 4.5.8 4.8 4.4l-2.3 2.6-.5 3Q17 19 14.2 21h-4.4Q7 19 6.8 14.8l-.5-3z" />
        <path className="island-chest" d="M6.9 7.5q2.5-1.6 4.6-.6v4.2q-2.4 1-4.4-.5zM17.1 7.5q-2.5-1.6-4.6-.6v4.2q2.4 1 4.4-.5z" />
        <path d="M12 12.6v6.6M9.6 14.2h4.8M9.9 16.8h4.2" />
      </>
    ),
  },
  {
    id: 'workouts',
    label: 'Workout',
    icon: (
      <>
        <path className="duo" d="M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z" />
        <path className="duo" d="M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z" />
        <path d="m2.5 21.5 1.4-1.4M20.1 3.9l1.4-1.4M9.6 14.4l4.8-4.8" />
      </>
    ),
  },
  {
    id: 'progress',
    label: 'Progress',
    icon: (
      <>
        <path d="M4 20h16" />
        <rect className="duo" x="5" y="12" width="3.5" height="8" rx="1" />
        <rect className="duo" x="10.25" y="8" width="3.5" height="12" rx="1" />
        <rect className="duo" x="15.5" y="4" width="3.5" height="16" rx="1" />
      </>
    ),
  },
  {
    // The Workout Library (Gym / Home / Hyrox programs), moved out of the
    // Workout screen's top tabs on 2026-12-04.
    id: 'library',
    label: 'Library',
    icon: (
      <>
        <rect className="duo" x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 3v18M12 8h4M12 12h4" />
      </>
    ),
  },
  {
    id: 'profile',
    label: 'Profile',
    icon: (
      <>
        <circle className="duo" cx="12" cy="8" r="4" />
        <path className="duo" d="M20 21a8 8 0 1 0-16 0" />
      </>
    ),
  },
];

/**
 * Floating bottom tabs: a small capsule. Only the open tab shows its name; the
 * tinted, ringed pill slides and the tab widens together. The client app's main
 * tabs by default; the coach's client screen passes its own (CoachDetailTabs).
 * `isLive` marks a tab whose clock is running. `profileIcon` (the client's
 * avatar) replaces the Profile tab's outline person. `iconOnly` is the
 * client's Instagram-style look: evenly spaced icons, no names, on see-through
 * glass; a soft pill slides behind the open tab (2026-11-29).
 */
export default function BottomIsland({
  activeTab, onSelect, hasDot = () => false, isLive = () => false,
  tabs = CLIENT_TABS, label: navLabel = 'Main', className = '', profileIcon = null, iconOnly = false,
}) {
  const activeIndex = tabs.findIndex((t) => t.id === activeTab);
  return (
    <nav className={`bottom-nav ${className}`.trim()} aria-label={navLabel}>
      <div className={`bottom-island${iconOnly ? ' bottom-island--icons' : ''}`} style={{ '--count': tabs.length }}>
        {activeIndex >= 0 && (
          <span className="bottom-island-pill" style={{ '--i': activeIndex }} aria-hidden="true" />
        )}
        {tabs.map(({ id, label, icon, tour }) => {
          const active = id === activeTab;
          const dot = !active && hasDot(id);
          const live = isLive(id);
          return (
            <button
              key={id}
              type="button"
              className={`nav-item ${active ? 'active' : ''}`}
              aria-label={`${label}${live ? ', running' : ''}${dot ? ', new' : ''}`}
              aria-current={active ? 'page' : undefined}
              data-tour={tour}
              onClick={() => onSelect(id)}
            >
              <span className="icon">
                {id === 'profile' && profileIcon
                  ? <span className="nav-avatar-wrap" aria-hidden="true">{profileIcon}</span>
                  : <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>}
                {live && <span className="nav-live-dot" aria-hidden="true" />}
                {dot && !live && <span className="unread-dot nav-unread-dot" aria-hidden="true" />}
              </span>
              {!iconOnly && <span className="nav-item-label" aria-hidden="true">{label}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
