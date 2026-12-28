import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import AdminIcon from './AdminIcon';
import './AdminOverview.css';

// Search for one admin list. With a `slot` (the header's search place) it is
// drawn up there; without one it sits where it is rendered.
export default function AdminSearchBox({ value, onChange, placeholder, slot }) {
  const inputRef = useRef(null);
  const box = (
    <div className="adm-search">
      <AdminIcon name="search" size={17} />
      <input
        ref={inputRef}
        type="text"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
  return slot ? createPortal(box, slot) : box;
}
