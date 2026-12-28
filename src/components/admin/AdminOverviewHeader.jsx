import React from 'react';
import AdminIcon from './AdminIcon';
import './AdminOverview.css';

const TABS = [
  { key: 'clients', icon: 'users', label: 'Clients' },
  { key: 'coaches', icon: 'medal', label: 'Coaches' },
  { key: 'exercises', icon: 'dumbbell', label: 'Exercises' }
];

// Title, tabs with their counts, the open tab's search and Refresh, in one
// row. The search box itself lives in each list (so typing re-renders only
// that list, not the whole TrainerDashboard) and is portalled into the slot.
export default function AdminOverviewHeader({ activeTab, onTabChange, counts = {}, unreadReplies = 0, onRefresh, refreshing, toast, searchSlotRef }) {
  return (
    <div className="adm-header">
      <h4 className="adm-title">Super-Admin</h4>
      <div className="adm-tabs" role="tablist" aria-label="Super-Admin sections">
        {TABS.map(tab => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className="adm-tab"
            onClick={() => onTabChange(tab.key)}
          >
            <AdminIcon name={tab.icon} />
            {tab.label}
            <span className="adm-tab-count">{counts[tab.key]}</span>
            {tab.key === 'clients' && unreadReplies > 0 && (
              <span className="unread-dot" aria-label={`${unreadReplies} new replies`} />
            )}
          </button>
        ))}
      </div>
      <div className="adm-search-slot" ref={searchSlotRef} />
      <button type="button" className={`adm-refresh ${refreshing ? 'is-busy' : ''}`} onClick={onRefresh} disabled={refreshing} title="Refresh data" aria-label="Refresh data">
        <AdminIcon name="refresh" size={17} />
      </button>
      {toast && <div className="adm-toast" role="status">{toast}</div>}
    </div>
  );
}
