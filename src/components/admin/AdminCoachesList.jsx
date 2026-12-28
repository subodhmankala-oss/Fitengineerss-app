import React, { useState } from 'react';
import { isSuperAdmin } from '../../services/accessControl';
import { getActivityStatus, isNewSignup, compareNewestJoinFirst, formatJoined } from '../../utils/activityStatus';
import { NewBadge } from './AdminClientsList';
import AdminSearchBox from './AdminSearchBox';
import { matchesSearch } from '../../utils/matchesSearch';

export default function AdminCoachesList({ coachesList = [], loadingAdmin, onToggleBlock, onViewClients, searchSlot }) {
  const [searchQuery, setSearchQuery] = useState('');

  if (loadingAdmin) {
    return (
      <div className="trainer-loading-container" style={{ padding: '40px 0' }}>
        <div className="trainer-spinner"></div>
        <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>Loading coaches details...</p>
      </div>
    );
  }

  if (coachesList.length === 0) {
    return (
      <div className="trainer-empty-state">
        <h5>No Registered Coaches</h5>
        <p>No coach profiles exist on the platform.</p>
      </div>
    );
  }

  // Newest sign-ups first, so a new coach is always at the top.
  const filteredCoaches = coachesList.filter(coach =>
    matchesSearch(searchQuery, [coach.name, coach.email, coach.brand, coach.phone])
  ).sort(compareNewestJoinFirst(coach => coach.signup_date));
  const newSignupCount = coachesList.filter(coach => isNewSignup(coach.signup_date)).length;

  return (
    <div className="glass-panel" style={{
      background: 'var(--bg-card)',
      borderTop: '1px solid var(--border-color)',
      borderBottom: '1px solid var(--border-color)',
      padding: '16px',
      overflowX: 'auto'
    }}>
      <h5 style={{ margin: '0 0 16px 0', fontSize: '0.9375rem', color: 'var(--text-main)', fontWeight: 700 }}>
        Coaches ({coachesList.length})
        {newSignupCount > 0 && (
          <span style={{ marginLeft: '8px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--tint-blue)' }}>
            · {newSignupCount} new this week
          </span>
        )}
      </h5>

      <AdminSearchBox
        slot={searchSlot}
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search coaches"
      />

      {filteredCoaches.length === 0 ? (
        <div className="trainer-empty-state">
          <h5>No Coaches Found</h5>
          <p>No coaches match "{searchQuery.trim()}".</p>
        </div>
      ) : (
      <table style={{ width: '100%', borderCollapse: 'collapse', color: 'var(--text-main)' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>
            <th style={{ padding: '10px 8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Coach</th>
            <th style={{ padding: '10px 8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textAlign: 'center' }}>Clients</th>
            <th style={{ padding: '10px 8px', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textAlign: 'right' }}>Action</th>
          </tr>
        </thead>
        <tbody>
          {filteredCoaches.map(coach => {
            const isSuper = coach.email && isSuperAdmin(coach.email);
            const activity = getActivityStatus(coach.last_login);
            return (
              <tr key={coach.id} style={{ borderBottom: '1px solid rgba(var(--fg-rgb), 0.03)', height: '64px' }}>
                <td style={{ padding: '8px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center' }}>
                      <span style={{ 
                        display: 'inline-block', width: '7px', height: '7px', borderRadius: '50%',
                        background: coach.isBlocked ? 'var(--danger)' : 'var(--primary-accent-light)', marginRight: '6px' 
                      }} />
                      {coach.name}
                      {isNewSignup(coach.signup_date) && <span style={{ marginLeft: '6px' }}><NewBadge /></span>}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{coach.email}</div>
                    {/* Phone is compulsory for coaches (PhoneGate blocks the
                        dashboard until one is added) — flag the ones still missing it. */}
                    <div style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '5px', color: coach.phone ? 'var(--text-muted)' : 'var(--danger)' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                      </svg>
                      {coach.phone
                        ? <a href={`tel:${coach.phone}`} style={{ color: 'inherit', textDecoration: 'none' }}>{coach.phone}</a>
                        : 'No phone added'}
                    </div>
                    {coach.signup_date && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        🗓️ Joined {formatJoined(coach.signup_date)}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                      <span style={{
                        background: 'rgba(var(--fg-rgb), 0.04)',
                        border: '1px solid rgba(var(--fg-rgb), 0.06)',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        fontSize: '0.75rem',
                        color: 'var(--text-muted)'
                      }}>
                        {coach.brand}
                      </span>
                      {(coach.experienceYears ?? null) !== null && (
                        <span style={{
                          background: 'rgba(245, 158, 11, 0.08)',
                          border: '1px solid rgba(245, 158, 11, 0.15)',
                          color: '#f59e0b',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700
                        }}>
                          {coach.experienceYears} yrs exp
                        </span>
                      )}
                      <span
                        title={coach.last_login ? new Date(coach.last_login).toLocaleString() : 'No login recorded yet'}
                        style={{
                          background: activity.bg,
                          border: `1px solid ${activity.border}`,
                          color: activity.color,
                          padding: '1px 5px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700
                        }}
                      >
                        ⏱ {activity.label}
                      </span>
                    </div>
                  </div>
                </td>
                <td style={{ padding: '8px', textAlign: 'center', verticalAlign: 'middle' }}>
                  <button
                    type="button"
                    onClick={() => onViewClients(coach)}
                    title="View clients"
                    style={{
                      background: 'rgba(139, 92, 246, 0.08)',
                      border: '1px solid rgba(139, 92, 246, 0.15)',
                      color: 'var(--tint-violet)',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      margin: '0 auto'
                    }}
                  >
                    👥 {coach.clientsCount}
                  </button>
                </td>
                <td style={{ padding: '8px', textAlign: 'right', verticalAlign: 'middle' }}>
                  {isSuper ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingRight: '8px' }}>Admin</span>
                  ) : (
                    <button
                      onClick={() => onToggleBlock(coach)}
                      style={{
                        background: coach.isBlocked ? 'rgba(var(--accent-rgb), 0.08)' : 'rgba(239, 68, 68, 0.08)',
                        border: `1px solid ${coach.isBlocked ? 'rgba(var(--accent-rgb), 0.2)' : 'rgba(239, 68, 68, 0.2)'}`,
                        color: coach.isBlocked ? 'var(--accent-text)' : 'var(--danger)',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {coach.isBlocked ? 'Unblock' : 'Block'}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      )}
    </div>
  );
}
