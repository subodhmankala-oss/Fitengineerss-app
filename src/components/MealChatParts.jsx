// Pieces of the meal chat shared by the client's sheet (MealCheckSheet), the
// coach / team sheet (MealCheckCoachSheet) and the Profile "Chats & meals"
// row. Line icons only, tint + ring when selected (feedback-ui-style).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import databaseService from '../services/databaseService';
import { planView, planTitle } from '../utils/proteinPlan';
import { updateMealDay } from '../utils/mealDay';
import { OIL_LEVELS } from '../utils/mealCheck';
import { photoCache } from '../utils/mealPhoto';
import { BowlIcon, CameraIcon, CheckIcon, LockIcon, MacroTags } from './MealCheckParts';

const svg = (children, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const SparkIcon = ({ size }) => svg(<path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4zM18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />, size);
export const SwapIcon = ({ size }) => svg(<><path d="M7 4 3 8l4 4" /><path d="M3 8h13" /><path d="m17 20 4-4-4-4" /><path d="M21 16H8" /></>, size);
export const ChevronIcon = ({ size, up }) => svg(<path d={up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />, size);
export const SendIcon = ({ size }) => svg(<><path d="M10 14 21 3" /><path d="m21 3-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1z" /></>, size);
export const PencilIcon = ({ size }) => svg(<><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>, size);
export const ChatsIcon = ({ size }) => svg(<><path d="M21 14l-3-3h-7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1z" /><path d="M14 15v2a1 1 0 0 1-1 1H6l-3 3V11a1 1 0 0 1 1-1h2" /></>, size);

export function ProteinBar({ eaten, target, slim = false }) {
  const pct = target > 0 ? Math.min(100, Math.round((eaten / target) * 100)) : 0;
  return (
    <span className={`mch-bar${slim ? ' slim' : ''}${pct >= 95 ? ' full' : ''}`} role="img" aria-label={`Protein ${eaten} of ${target} grams`}>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}

// Green strip on top of the chat. Folded: title + bar. Open: Veg / Any,
// one food per meal with +g, ⇄ swap and a tick.
export function MealPlanStrip({ day, target, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const { plan, eaten, tickKey } = planView(day, target);
  const done = eaten >= target - 5;
  const title = done ? 'Protein on track today' : planTitle();
  const toggleTick = (k) => updateMealDay(d => ({ ticks: { ...d.ticks, [k]: !d.ticks[k] } }));
  const swap = (slot) => updateMealDay(d => ({ swaps: { ...d.swaps, [slot]: (d.swaps[slot] || 0) + 1 } }));
  const setVeg = (veg) => updateMealDay(() => ({ veg, swaps: {} }));

  return (
    <div className={`mch-strip${open ? ' open' : ''}`}>
      <button type="button" className="mch-strip-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span className="mch-strip-icon"><SparkIcon size={16} /></span>
        <span className="mch-strip-title">{title}</span>
        <span className="mch-strip-g">{eaten} / {target} g</span>
        <ChevronIcon size={16} up={open} />
      </button>
      <ProteinBar eaten={eaten} target={target} />
      {open && (
        <div className="mch-strip-body">
          <div className="mch-seg" role="radiogroup" aria-label="Food type">
            <button type="button" role="radio" aria-checked={!day.veg} className={!day.veg ? 'on' : ''} onClick={() => setVeg(false)}>Any</button>
            <button type="button" role="radio" aria-checked={day.veg} className={day.veg ? 'on' : ''} onClick={() => setVeg(true)}>Veg</button>
          </div>
          {plan.foods.length === 0 && (
            <p className="mch-strip-note">{day.meals.length ? 'Nothing to add. Keep it up.' : 'Check a meal and this fills in.'}</p>
          )}
          {plan.foods.map(f => {
            const k = tickKey(f);
            const ticked = !!day.ticks[k];
            return (
              <div key={k} className={`mch-food${ticked ? ' ticked' : ''}`}>
                <button type="button" className="mch-tick" role="checkbox" aria-checked={ticked} aria-label={`Ate ${f.food.name}`} onClick={() => toggleTick(k)}>
                  {ticked && <CheckIcon size={13} />}
                </button>
                <span className="mch-food-text"><small>{f.slot}</small>{f.food.name}</span>
                <span className="mch-food-g">+{f.food.protein} g</span>
                {f.options > 1 && (
                  <button type="button" className="mch-swap" aria-label={`Swap ${f.food.name}`} onClick={() => swap(f.slot)}><SwapIcon size={15} /></button>
                )}
              </div>
            );
          })}
          <p className="mch-strip-note">From today&apos;s meals on this phone · starts fresh at 12 AM</p>
        </div>
      )}
    </div>
  );
}

// Today: "2:11 PM"; an older kept team message: "1 Dec, 2:11 PM".
const timeOf = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${t}`;
};

function Ticks({ read }) {
  return <span className={`mch-ticks${read ? ' read' : ''}`} aria-label={read ? 'Read' : 'Sent'}>{read ? '✓✓' : '✓'}</span>;
}

// Plate photos load once per meal and stay in memory for this visit (they
// are on the server only until 12 AM) — photoCache in utils/mealPhoto.js.
// The plate photo on a meal card — the coach (and the client) see what was
// eaten; tap for full size.
function MealPhoto({ mealId }) {
  const [src, setSrc] = useState(() => photoCache.get(mealId) || null);
  const [failed, setFailed] = useState(false);
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (src || failed) return undefined;
    let live = true;
    databaseService.mealCheck('photo', { mealId })
      .then(res => { if (res?.image) { photoCache.set(mealId, res.image); if (live) setSrc(res.image); } else if (live) setFailed(true); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [mealId, src, failed]);
  if (failed) return null;
  if (!src) return <div className="mch-meal-photo loading" aria-label="Loading photo" />;
  return (
    <>
      <button type="button" className="mch-meal-photo" onClick={() => setBig(true)} aria-label="See the plate photo">
        <img src={src} alt="Meal photo" />
      </button>
      {big && createPortal(
        <div className="mch-photo-big" onClick={() => setBig(false)} role="dialog" aria-label="Meal photo">
          <img src={src} alt="Meal photo, full size" />
        </div>,
        document.body
      )}
    </>
  );
}

// onEdit: client only — the coach / team just sees the meal.
function MealCard({ meal, onEdit }) {
  const t = meal.totals || {};
  const oil = meal.oil && meal.oil !== 'normal' ? OIL_LEVELS.find(o => o.key === meal.oil)?.label : null;
  return (
    <>
      {meal.hasPhoto && <MealPhoto mealId={meal.id} />}
      <div className="mch-meal-head"><BowlIcon size={14} /> {meal.mealLabel}</div>
      <div className="mch-meal-nums">
        <b>{t.kcal}</b> kcal
        <span className="p">P {t.protein} g</span><span className="c">C {t.carbs} g</span><span className="f">F {t.fat} g</span>
      </div>
      <MacroTags totals={t} />
      {meal.items?.length > 0 && (
        <div className="mch-meal-items">
          {meal.items.map((it, i) => (
            <span key={`${it.name}-${i}`}>
              {i > 0 && ' · '}
              {it.name}
              {it.amount && <span className="mch-amt"> {it.amount}</span>}
              {it.est && <span className="mch-est" title="Not in our food table: the AI guessed these numbers">est.</span>}
            </span>
          ))}
          {oil ? ` · oil ${oil.toLowerCase()}` : ''}
        </div>
      )}
      {meal.items?.some(it => it.est) && (
        <div className="mch-est-note"><span className="mch-est">est.</span> AI guess, not from our food table.{meal.hasPhoto ? ' Check the photo.' : ''}</div>
      )}
      {(meal.editedAt || onEdit) && (
        <div className="mch-meal-foot">
          {meal.editedAt && <span className="mch-edited">Edited</span>}
          {onEdit && (
            <button type="button" className="mch-fix" onClick={() => onEdit(meal)} aria-label={`Fix ${meal.mealLabel}`}>
              <PencilIcon size={13} /> Fix
            </button>
          )}
        </div>
      )}
    </>
  );
}

// items from utils/mealThread.buildMealThread.
// notice: small centred line at the top of the chat (like WhatsApp's
// encryption note) — what stays and what goes (mockup option 2, 2026-12-07).
// tailKey: change it to scroll to the bottom (e.g. a new stage of the photo
// card); typing into that card doesn't.
export function MealThread({ items, emptyText, notice, tailKey, onEditMeal, children }) {
  const ref = useRef(null);
  const count = items.length;
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, tailKey]);
  return (
    <div className="mch-thread" ref={ref}>
      {notice && <div className="mch-notice"><LockIcon size={12} /> {notice}</div>}
      {count === 0 && emptyText && <div className="mch-empty">{emptyText}</div>}
      {items.map(i => {
        if (i.type === 'divider') return <div key={i.key} className="mch-divider"><span>Today</span></div>;
        const side = i.mine ? 'me' : 'them';
        return (
          <div key={i.key} className={`mch-row ${side}`}>
            <div className={`mch-bubble ${side}${i.type === 'meal' ? ' meal' : ''}`}>
              {i.type === 'meal' ? <MealCard meal={i.meal} onEdit={i.mine ? onEditMeal : undefined} /> : i.text}
              <span className="mch-time">{timeOf(i.at)}{i.mine && <Ticks read={i.read && !i.kept} />}</span>
            </div>
          </div>
        );
      })}
      {children}
    </div>
  );
}

// Chips + text box + Send; onCamera shows the camera button (client only).
export function ChatComposer({ chips = [], onSend, onCamera, placeholder, busy }) {
  const [text, setText] = useState('');
  const send = async (value) => {
    const v = (value ?? text).trim();
    if (!v || busy) return;
    const ok = await onSend(v);
    if (ok !== false && value === undefined) setText('');
  };
  return (
    <div className="mch-composer">
      {chips.length > 0 && (
        <div className="mch-chips">
          {chips.map(c => <button key={c} type="button" className="mch-chip" onClick={() => send(c)} disabled={busy}>{c}</button>)}
        </div>
      )}
      <div className="mch-input-row">
        {onCamera && (
          <button type="button" className="mch-cam" onClick={onCamera} aria-label="Check a meal"><CameraIcon size={20} /></button>
        )}
        <input
          type="text"
          className="mch-input"
          value={text}
          maxLength={1000}
          placeholder={placeholder}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') send(); }}
          aria-label="Message"
        />
        <button type="button" className="mch-send" onClick={() => send()} disabled={busy || !text.trim()} aria-label="Send"><SendIcon size={18} /></button>
      </div>
    </div>
  );
}
