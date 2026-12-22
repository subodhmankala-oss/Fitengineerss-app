import React from 'react';
import Avatar from './Avatar';
import { getActivityStatus, daysSinceLogin } from '../utils/activityStatus';
import { buildQuietMessage } from '../utils/quietClients';
import { toWhatsappNumber, openWhatsapp } from '../utils/whatsappNudge';
import { BREAK_REASONS, formatBreakDateShort } from '../utils/clientBreaks';
import { BreakReasonIcon } from './ClientBreakIcons';
import './CoachClientList.css';

const GOAL_CLASS = (goal = '') => {
  const g = goal.toLowerCase();
  if (g.includes('fat')) return 'fat';
  if (g.includes('muscle')) return 'muscle';
  if (g.includes('gut')) return 'gut';
  return 'other';
};
const GOAL_SHORT = { 'Fat Loss': 'Fat loss', 'Muscle Building': 'Muscle', 'Gut Fix': 'Gut fix', 'Gut Health': 'Gut fix', 'General Fitness': 'Fitness' };

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function WeekDots({ glance, live = false }) {
  return (
    <span className="ccl-week" aria-label={`${glance.weekCount} workout day${glance.weekCount === 1 ? '' : 's'} this week`}>
      {glance.days.map((on, i) => (
        <span
          key={i}
          className={live && i === glance.todayIndex
            ? 'ccl-day live'
            : `ccl-day${on ? ' on' : ''}${glance.offDays?.[i] ? ' off' : ''}${i === glance.todayIndex ? ' today' : ''}${i > glance.todayIndex ? ' future' : ''}`}
          aria-hidden="true"
        >{DAY_LETTERS[i]}</span>
      ))}
    </span>
  );
}

const WhatsappIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" />
    <path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" />
  </svg>
);

const MealBowlIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 11h16a1 1 0 0 1 1 1v.5c0 1.5-2.5 5.5-9 5.5s-9-4-9-5.5V12a1 1 0 0 1 1-1z" /><path d="M12 11c.6-2.5 2-4 4-5" />
  </svg>
);

const Chevron = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="9 6 15 12 9 18" />
  </svg>
);

// Coach's client list (option 2, "coach's glance"): one card, a row per
// client with this week's Mon–Sun workout dots. Clients with no workout for
// NEEDS_YOU_DAYS+ days get a red "since last workout" line (the only red on
// the list) and a WhatsApp button with a check-in message already written.
// Under a live client's day dots: which workout and how far in ("Strength &
// Conditioning v3 · 9 sets done"), so the coach knows what they're doing
// without opening them. Its own line: beside the 7 dots a phone had room for
// about four letters of the name. Shortens with "…" if it still won't fit.
function liveDetailText(session) {
  const plan = session?.planName || '';
  const sets = Number(session?.doneSets) || 0;
  return [plan, sets > 0 ? `${sets} set${sets === 1 ? '' : 's'} done` : ''].filter(Boolean).join(' · ');
}

// A client training right now (liveIds) gets a pulsing green today dot. Email and phone are deliberately not shown — the
// search box still matches email, and contact lives in the client's details.
export default function CoachClientList({
  clients,
  glances,
  recaps = {},
  liveIds = null,
  mealChecks = null,
  demoRow = null,
  onOpen,
  hasUnread,
  isNewConnection,
  showGenericTag = false,
}) {
  const coachName = (localStorage.getItem('userName') || '').trim();
  const coachBrand = (localStorage.getItem('userBrand') || 'Fitengineers').trim();
  const signOff = coachName ? `${coachName} · ${coachBrand}` : coachBrand;

  const activeCount = clients.filter(c => !c.paused_at).length;
  // Whoever is training right now goes to the top; everyone else keeps the
  // order they came in (Array.prototype.sort is stable).
  const isLive = c => !!liveIds?.has(c.id) && !c.paused_at;
  const ordered = liveIds?.size
    ? [...clients].sort((a, b) => Number(isLive(b)) - Number(isLive(a)))
    : clients;

  return (
    <div className="ccl-wrap">
      <div className="ccl-head">
        <span>Clients · {activeCount}</span>
        <span className="ccl-head-key">This week</span>
      </div>
      <div className="ccl-card">
        {demoRow}
        {ordered.map((client, rowIndex) => {
          const glance = glances?.[client.id];
          const paused = !!client.paused_at;
          const live = isLive(client);
          // Training right now beats "needs you" — they're back.
          const needs = !!glance?.needsYou && !live;
          const activity = getActivityStatus(client.last_login);
          const activityLabel = client.last_login
            ? `App: ${activity.label} · last seen ${new Date(client.last_login).toLocaleString()}`
            : `App: ${activity.label}`;
          // Main goal first, then the second goal if the client picked one.
          const goals = [...new Set([client.userGoal, client.userSecondaryGoal].filter(Boolean))];
          const open = () => { if (!paused) onOpen(client); };
          // On a break the whole row takes the reason's colour (Holiday blue,
          // Illness violet, Emergency red, Other amber).
          const away = glance?.away && !live ? glance.away : null;
          const awayMeta = away ? (BREAK_REASONS[away.reason] || BREAK_REASONS.other) : null;
          const awayTitle = away ? `${awayMeta.label}: ${away.note}` : undefined;

          return (
            <div
              key={client.id}
              className={`ccl-row${needs ? ' needs' : ''}${paused ? ' paused' : ''}${away ? ' away' : ''}`}
              style={away ? { '--c': awayMeta.color, '--c-rgb': awayMeta.rgb } : undefined}
              role="button"
              tabIndex={paused ? -1 : 0}
              aria-disabled={paused || undefined}
              title={paused ? 'Unpause this client (Client Payments) to manage them again' : undefined}
              onClick={open}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
            >
              <span className="ccl-avatar">
                <Avatar className="client-avatar" email={client.email} name={client.userName} avatarUrl={client.avatarUrl} size={40} />
                {hasUnread(client.id) && <span className="unread-dot ccl-unread" aria-label="New update" />}
                {away ? (
                  // On a break: the reason's icon sits where the app dot is.
                  <span className="ccl-app-dot ccl-break-badge" role="img" title={awayTitle} aria-label={`${awayMeta.status}, ${glance.label}`}>
                    <BreakReasonIcon reason={away.reason} size={14} strokeWidth={2.4} />
                  </span>
                ) : (
                  <span className="ccl-app-dot" role="img" title={activityLabel} aria-label={activityLabel} style={{ background: activity.color }} />
                )}
              </span>

              <span className="ccl-body">
                <span className="ccl-top">
                  <span className="ccl-name-line">
                    <span className="ccl-name">{client.userName}</span>
                    {goals.map(g => (
                      <span key={g} className={`ccl-goal ${GOAL_CLASS(g)}`}>{GOAL_SHORT[g] || g}</span>
                    ))}
                  </span>
                  <span className="ccl-tags">
                    {mealChecks?.[client.id] && (
                      // Meal chat waiting (meal or message) — goes when the coach opens it.
                      <span className="ccl-pill meal" title="Meal chat waiting — clears at 12 AM">
                        <MealBowlIcon />{mealChecks[client.id].latestMeal
                          ? `${mealChecks[client.id].latestMeal.totals.kcal} kcal`
                          : `${mealChecks[client.id].messages} new`}
                      </span>
                    )}
                    {isNewConnection(client.id) && <span className="ccl-pill new">New</span>}
                    {paused && <span className="ccl-pill muted">Paused</span>}
                    {showGenericTag && !client.coach_id && <span className="ccl-pill muted">Generic</span>}
                  </span>
                </span>
                <span className="ccl-sub">
                  {!glance ? (
                    !glances && (
                      // Loading this week's workouts: the 7 day dots pulse in place,
                      // each row a beat after the one above (a ripple down the list).
                      <span className="ccl-week ccl-week-loading" aria-label="Loading this week" style={{ '--row-delay': `${Math.min(rowIndex, 8) * 0.12}s` }}>
                        {DAY_LETTERS.map((_, i) => <span key={i} className="ccl-day" aria-hidden="true" />)}
                      </span>
                    )
                  ) : needs ? (
                    <span className="ccl-alert">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>
                      {glance.label}
                    </span>
                  ) : away ? (
                    <>
                      <WeekDots glance={glance} />
                      <span className="ccl-away" title={awayTitle}>
                        {awayMeta.short} · back {formatBreakDateShort(away.backDate)}
                      </span>
                    </>
                  ) : live ? (
                    <>
                      <WeekDots glance={glance} live />
                      <span className="ccl-sub-text live">Training now</span>
                    </>
                  ) : (
                    <>
                      <WeekDots glance={glance} />
                      {/* The filled dots already show how many days they trained; text only
                          when the week is empty, to say how long ago the last workout was. */}
                      {glance.weekCount === 0 && <span className="ccl-sub-text">{glance.label}</span>}
                    </>
                  )}
                </span>
                {live && glance && liveDetailText(liveIds?.get?.(client.id)) && (
                  <span className="ccl-live-line">{liveDetailText(liveIds.get(client.id))}</span>
                )}
              </span>

              {needs ? (
                <button
                  type="button"
                  className="ccl-wa"
                  aria-label={`WhatsApp ${client.userName}`}
                  title={toWhatsappNumber(client.phone) ? 'Send a check-in on WhatsApp' : 'No phone number saved — WhatsApp will ask who to send it to'}
                  onClick={e => {
                    e.stopPropagation();
                    openWhatsapp(toWhatsappNumber(client.phone), buildQuietMessage(client, daysSinceLogin(client.last_login), signOff, recaps[client.id]));
                  }}
                >
                  <WhatsappIcon />
                </button>
              ) : !paused && (
                <span className="ccl-chev"><Chevron /></span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
