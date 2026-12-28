import React, { useState } from 'react';
import { getAdminActivity, isNewSignup, compareNewestJoinFirst, compareLongestAwayFirst, formatJoined, formatJoinedShort } from '../../utils/activityStatus';
import AdminIcon from './AdminIcon';
import AdminSearchBox from './AdminSearchBox';
import AdminWhatsappNudge from './AdminWhatsappNudge';
import { matchesSearch } from '../../utils/matchesSearch';
import './AdminOverview.css';

const GOALS = ['All', 'Fat Loss', 'Muscle Building', 'Gut Fix'];

const TILES = [
  { key: 'new', label: 'New this week', hint: 'Joined in 7 days', color: '#4364bd' },
  { key: 'active', label: 'Active recently', hint: 'Opened app in 3 days', color: '#10b981' },
  { key: 'slipping', label: 'Slipping away', hint: 'Away 3–5 days', color: '#f59e0b' },
  { key: 'inactive-long', label: 'Gone quiet', hint: 'Away 6+ days', color: '#ef4444' },
  { key: 'never', label: 'Never logged in', hint: 'Signed up only', color: '#94a3b8' }
];

// Boxes with a "WhatsApp these clients" bar, and the ones where the person
// away the longest comes first (everything else lists newest sign-ups first).
const NUDGE_TILES = ['new', 'slipping', 'inactive-long', 'never'];
const LONGEST_AWAY_TILES = ['slipping', 'inactive-long'];

const initials = (client) => (client.userName || client.email || '?')
  .trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

export default function AdminClientsList({
  clients = [],
  goalFilter = 'All',
  setGoalFilter,
  activityFilter = null,
  setActivityFilter,
  loadingClients,
  coachesList = [],
  onSelectCoachDetails,
  // Clients with an unread notification (e.g. "new client signed up") —
  // blue dot on their avatar. See clientNotifications in TrainerDashboard.
  unreadClientIds = new Set(),
  // Latest reply per client to a founder message: { [clientId]: { reply, at } }.
  founderReplies = {},
  // Client ids whose latest reply hasn't been seen yet, and the handler that
  // marks one seen (TrainerDashboard keeps this per device).
  unreadReplyIds = new Set(),
  onMarkReplyRead,
  // Opens the founder-message composer for this client (TrainerDashboard).
  onMessageClient,
  // Where the search box is drawn (the Super-Admin header).
  searchSlot
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyNewReplies, setOnlyNewReplies] = useState(false);
  // Phones show a short row; tapping it opens the rest.
  const [openId, setOpenId] = useState(null);

  if (loadingClients) {
    return (
      <div className="trainer-loading-container" style={{ padding: '40px 0' }}>
        <div className="trainer-spinner"></div>
        <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>Loading clients list...</p>
      </div>
    );
  }

  const inTile = (c, key) => (key === 'new' ? isNewSignup(c.joined_at) : getAdminActivity(c.last_login).key === key);
  const longestAwayFirst = LONGEST_AWAY_TILES.includes(activityFilter);
  const compare = longestAwayFirst
    ? compareLongestAwayFirst(c => c.last_login)
    : compareNewestJoinFirst(c => c.joined_at);

  // Everyone in the picked box, in list order. The WhatsApp bar uses this, so
  // search, goal and reply filters never quietly drop someone from it.
  const tileClients = clients.filter(c => !activityFilter || inTile(c, activityFilter)).sort(compare);

  const filteredClients = tileClients.filter(c => {
    // Only while there are unread replies — once the last one is marked read
    // the toggle button disappears, and a still-on filter would hide everyone.
    if (onlyNewReplies && unreadReplyIds.size > 0 && !unreadReplyIds.has(c.id)) return false;
    const coachName = coachesList.find(co => co.id === c.coach_id)?.name;
    return (goalFilter === 'All' || c.userGoal === goalFilter) &&
      matchesSearch(searchQuery, [c.userName, c.email, c.phone, coachName]);
  });
  const pickedTile = TILES.find(t => t.key === activityFilter);

  return (
    <div className="adm-clients">
      <AdminSearchBox slot={searchSlot} value={searchQuery} onChange={setSearchQuery} placeholder="Search clients" />

      {/* Counts cover ALL clients, so they don't shift with the goal filter. */}
      <div className="adm-tiles">
        {TILES.map(tile => {
          const picked = activityFilter === tile.key;
          return (
            <button
              key={tile.key}
              type="button"
              className="adm-tile"
              aria-pressed={picked}
              style={{ '--tile': tile.color }}
              onClick={() => setActivityFilter && setActivityFilter(picked ? null : tile.key)}
            >
              <span className="adm-tile-count"><i className="adm-dot" />{clients.filter(c => inTile(c, tile.key)).length}</span>
              <span className="adm-tile-label">{tile.label}</span>
              <span className="adm-tile-hint">{tile.hint}</span>
            </button>
          );
        })}
      </div>

      {/* key resets the panel when switching boxes. */}
      {NUDGE_TILES.includes(activityFilter) && (
        <AdminWhatsappNudge key={activityFilter} clients={tileClients} coachesList={coachesList} tileKey={activityFilter} />
      )}

      <div className="adm-filters">
        <div className="adm-goals">
          {GOALS.map(goal => (
            <button key={goal} type="button" className="adm-pill" aria-pressed={goalFilter === goal} onClick={() => setGoalFilter(goal)}>
              {goal === 'All' ? 'All goals' : goal}
            </button>
          ))}
        </div>
        {unreadReplyIds.size > 0 && (
          <button type="button" className="adm-btn is-violet adm-replies" aria-pressed={onlyNewReplies} onClick={() => setOnlyNewReplies(v => !v)}>
            <AdminIcon name="chat" size={15} />
            {onlyNewReplies ? 'Show everyone' : `${unreadReplyIds.size} new ${unreadReplyIds.size === 1 ? 'reply' : 'replies'}`}
          </button>
        )}
      </div>

      {filteredClients.length === 0 ? (
        <div className="trainer-empty-state">
          <h5>No Clients Found</h5>
          <p>{searchQuery.trim() ? `No clients match "${searchQuery.trim()}".` : 'No client profiles match the current filter.'}</p>
        </div>
      ) : (
        <div className="adm-list">
          <div className="adm-list-head">
            <span>{filteredClients.length} {pickedTile ? pickedTile.label.toLowerCase() : filteredClients.length === 1 ? 'client' : 'clients'}</span>
            <span>Phone</span>
            <span>Goal</span>
            <span>Coach</span>
            <span className={longestAwayFirst ? '' : 'is-sorted'}>Joined{!longestAwayFirst && ' ↓'}</span>
            <span className={longestAwayFirst ? 'is-sorted' : ''}>Last active{longestAwayFirst && ' ↓'}</span>
            <span />
          </div>
          {filteredClients.map(client => {
            const coach = coachesList.find(c => c.id === client.coach_id);
            const coachName = coach ? coach.name : (client.coach_id ? 'Attached' : 'Self-guided');
            const activity = getAdminActivity(client.last_login);
            const reply = founderReplies[client.id];
            const unread = unreadReplyIds.has(client.id);
            const isOpen = unread || openId === client.id;
            const joined = client.joined_at ? formatJoinedShort(client.joined_at) : '';
            return (
              <div
                key={client.id}
                className={`adm-row ${isOpen ? 'is-open' : ''}`}
                onClick={(e) => { if (!e.target.closest('a, button')) setOpenId(id => (id === client.id ? null : client.id)); }}
              >
                <div className="adm-who">
                  <span className="adm-avatar" aria-hidden="true">
                    {initials(client)}
                    {unreadClientIds.has(client.id) && <span className="unread-dot" />}
                  </span>
                  <span className="adm-who-text">
                    <span className="adm-name">
                      <span>{client.userName || <em>No name yet</em>}</span>
                      {isNewSignup(client.joined_at) && <NewBadge />}
                    </span>
                    <span className="adm-email">{client.email}</span>
                    <span className="adm-phone-sub">{joined ? `Joined ${joined} · ` : ''}{coachName}</span>
                  </span>
                </div>
                <span className="adm-cell adm-tel">{client.phone ? <a href={`tel:${client.phone}`}>{client.phone}</a> : '–'}</span>
                <span className="adm-cell adm-goal">
                  {client.userGoal ? `${client.userGoal}${client.userSecondaryGoal ? ` + ${client.userSecondaryGoal}` : ''}` : '–'}
                </span>
                <span className="adm-cell adm-coach">
                  {coach && onSelectCoachDetails
                    ? <button type="button" className="adm-link" onClick={() => onSelectCoachDetails(coach)}>{coachName}</button>
                    : coachName}
                </span>
                <span className="adm-cell adm-joined" title={client.joined_at ? formatJoined(client.joined_at) : undefined}>{joined || '–'}</span>
                <span className="adm-active" title={client.last_login ? new Date(client.last_login).toLocaleString() : 'No login recorded yet'}>
                  <i className="adm-dot" style={{ '--tile': activity.color }} />{activity.label}
                </span>
                <span className="adm-action">
                  {onMessageClient && (
                    <button type="button" className={`adm-btn ${unread ? 'is-violet' : ''}`} onClick={() => onMessageClient(client)}>
                      <AdminIcon name="chat" size={14} />{unread ? 'Reply' : 'Message'}
                    </button>
                  )}
                  {/* Phones only: says the row opens. */}
                  <button type="button" className="adm-chevron" aria-expanded={isOpen} aria-label={`Details for ${client.userName || client.email}`} onClick={() => setOpenId(id => (id === client.id ? null : client.id))}>
                    <AdminIcon name="chevron" size={16} />
                  </button>
                </span>
                {reply && (
                  <div className={`adm-reply ${unread ? 'is-unread' : ''}`}>
                    <p>
                      <b>{unread ? 'New reply:' : 'Replied:'}</b> {reply.reply}
                      {reply.at && <span> · {new Date(reply.at).toLocaleDateString()}</span>}
                    </p>
                    {unread && onMarkReplyRead && (
                      <button type="button" className="adm-link" onClick={() => onMarkReplyRead(client.id)}>Mark read</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NewBadge() {
  return (
    <span style={{
      background: 'rgba(59, 130, 246, 0.12)',
      border: '1px solid rgba(59, 130, 246, 0.3)',
      color: 'var(--tint-blue)',
      padding: '0 5px',
      borderRadius: '4px',
      fontSize: '0.75rem',
      fontWeight: 800,
      letterSpacing: '0.04em'
    }}>
      NEW
    </span>
  );
}
