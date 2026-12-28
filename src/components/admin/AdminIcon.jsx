import React from 'react';

const PATHS = {
  users: <><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 8M18 15c3 .5 4 3 4 6" /></>,
  medal: <><circle cx="12" cy="15" r="6" /><path d="M8 10 5 2h14l-3 8" /></>,
  dumbbell: <path d="M6 6v12M18 6v12M2 9v6M22 9v6M6 12h12" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m21 21-5-5" /></>,
  refresh: <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7" />,
  chat: <path d="M21 12a8 8 0 0 1-12 7l-5 1 1-4a8 8 0 1 1 16-4z" />,
  chevron: <path d="m9 5 7 7-7 7" />
};

// Line icons for the Super-Admin screens.
export default function AdminIcon({ name, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      {PATHS[name]}
    </svg>
  );
}
