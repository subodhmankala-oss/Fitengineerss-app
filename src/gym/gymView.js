// Pure helpers for the gym owner's own site (/gym). Kept apart from the
// components so those export only components (react-refresh lint).

const DAY_MS = 86400000;
const dayNum = (iso) => Math.floor(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / DAY_MS);

// One true/false per day, oldest first, ending today: did the member train?
export function visitGrid(sessionDates, today, days = 14) {
  const trained = new Set((sessionDates || []).map((d) => dayNum(d)));
  const end = dayNum(today);
  return Array.from({ length: days }, (_, i) => trained.has(end - (days - 1 - i)));
}

// Consecutive days trained, counting back from today — or from yesterday when
// they haven't trained yet today, so a streak doesn't read 0 every morning.
export function dayStreak(sessionDates, today) {
  const trained = new Set((sessionDates || []).map((d) => dayNum(d)));
  let day = dayNum(today);
  if (!trained.has(day)) day -= 1;
  let n = 0;
  while (trained.has(day)) { n += 1; day -= 1; }
  return n;
}

// The tag + one-tap action shown on a member row, from their training health.
// Ends soon / Payment due arrive with the Payments screen.
export const MEMBER_TAGS = {
  thriving: { label: 'Active', tone: 'green', action: 'High-five' },
  steady: { label: 'Active', tone: 'green', action: 'High-five' },
  slipping: { label: 'Slipping', tone: 'amber', action: 'Message' },
  quiet: { label: 'Stopped coming', tone: 'red', action: 'Message' },
  inactive: { label: 'Not started', tone: 'red', action: 'Message' },
  new: { label: 'New', tone: 'blue', action: 'Welcome' }
};

export function memberTag(client) {
  return MEMBER_TAGS[client.engagement?.status] || MEMBER_TAGS.steady;
}

export const MEMBER_FILTERS = [
  { key: 'all', label: 'Everyone', dot: '#1b2646', test: () => true },
  { key: 'stopped', label: 'Stopped coming', dot: '#f05b6b', test: (c, plans) => ['quiet', 'inactive'].includes(c.engagement?.status) && !isFrozen(plans?.[c.id]) },
  { key: 'slipping', label: 'Slipping', dot: '#ffb02e', test: (c, plans) => c.engagement?.status === 'slipping' && !isFrozen(plans?.[c.id]) },
  { key: 'new', label: 'New', dot: '#4a66c4', test: (c) => c.engagement?.status === 'new' },
  { key: 'active', label: 'Active', dot: '#2fbf8a', test: (c) => ['thriving', 'steady'].includes(c.engagement?.status) },
  { key: 'waiting', label: 'Waiting for a trainer', dot: '#94a3b8', test: (c) => !c.trainerName && !c.selfGuided }
];

// Filters that depend on each member's plan (need the memberPlans map).
export const PLAN_FILTERS = [
  { key: 'ends', label: 'Ends soon', dot: '#ffb02e', test: (c, plans) => ['ends-soon', 'expired'].includes(plans[c.id]?.state) },
  { key: 'due', label: 'Payment due', dot: '#f08a2e', test: (c, plans) => plans[c.id]?.state === 'due' },
  { key: 'frozen', label: 'Frozen', dot: '#4a66c4', test: (c, plans) => !!plans[c.id]?.freeze },
  { key: 'notrenew', label: 'Likely not to renew', dot: '#f05b6b', test: (c, plans) => isLikelyNotToRenew(c, plans[c.id]) }
];

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export const initials = (name) => {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

// Trainers ranked by the share of their members still training, then by how
// many members they have.
export function rankTrainers(trainers) {
  return [...trainers]
    .filter((t) => t.clientCount > 0)
    .sort((a, b) => ((b.stats.activePct ?? -1) - (a.stats.activePct ?? -1)) || (b.clientCount - a.clientCount));
}

// ─── Money: plans, memberships, payments ───
const dayNumber = (iso) => Math.floor(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / 86400000);
export const ENDS_SOON_DAYS = 7;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// YYYY-MM-DD plus n days, and "27 Jan" for a YYYY-MM-DD.
export const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);
export const shortDay = (iso) => `${Number(String(iso).slice(8, 10))} ${MONTH_SHORT[Number(String(iso).slice(5, 7)) - 1]}`;

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// Each member's CURRENT membership (the one that ends last) with what has been
// paid against it. state: due (still owes money) > frozen > expired > ends-soon > active.
// `freeze` is the member's running or upcoming plan freeze (sql/gym_plan_freeze.sql);
// the plan end date already includes the frozen days.
export function memberPlans(biz, today) {
  const paid = {};
  (biz?.paidByMembership || []).forEach((p) => { paid[p.membership_id] = (paid[p.membership_id] || 0) + p.amount_inr; });
  const freezeOf = memberFreezes(biz, today);
  const out = {};
  (biz?.memberships || []).forEach((m) => {
    const prev = out[m.member_id];
    if (prev && prev.endsOn >= m.ends_on) return;
    const daysLeft = dayNumber(m.ends_on) - dayNumber(today);
    const due = Math.max(0, m.price_inr - (paid[m.id] || 0));
    const freeze = freezeOf[m.member_id] || null;
    const state = due > 0 ? 'due' : freeze?.running ? 'frozen' : daysLeft < 0 ? 'expired' : daysLeft <= ENDS_SOON_DAYS ? 'ends-soon' : 'active';
    out[m.member_id] = { membershipId: m.id, planName: m.plan_name, endsOn: m.ends_on, daysLeft, price: m.price_inr, paid: paid[m.id] || 0, due, state, freeze };
  });
  return out;
}

// ─── Plan freeze ───
export const FREEZE_DAYS = [7, 15, 30];
export const FREEZE_MAX_DAYS = 90;
export const FREEZE_REASONS = [
  { key: 'travel', label: 'Travel' }, { key: 'illness', label: 'Illness' }, { key: 'injury', label: 'Injury' },
  { key: 'exams', label: 'Exams' }, { key: 'other', label: 'Other' }
];
export const freezeReasonLabel = (key) => FREEZE_REASONS.find((r) => r.key === key)?.label || '';

// Each member's freeze that is running today or still to come (at most one).
// running = today is a frozen day; daysLeft = frozen days from today on.
export function memberFreezes(biz, today) {
  const out = {};
  if (!today) return out;
  (biz?.freezes || []).forEach((f) => {
    if (f.ends_on < today) return;
    const running = f.starts_on <= today;
    const daysLeft = dayNumber(f.ends_on) - dayNumber(running ? today : f.starts_on) + 1;
    const backOn = addDays(f.ends_on, 1);
    out[f.member_id] = { id: f.id, startsOn: f.starts_on, endsOn: f.ends_on, backOn, reason: f.reason || null, running, daysLeft };
  });
  return out;
}

// The plan end date after freezing it for `days` more days.
export function frozenEndDate(endsOn, days) {
  return addDays(endsOn, days);
}

// A member who froze their plan is away on purpose: leave them out of the
// "stopped coming / slipping / we miss you / likely to leave" lists.
export const isFrozen = (plan) => !!plan?.freeze?.running;

// Money in by calendar month: the last `count` months ending with today's,
// oldest first, plus this month's total. Month keys are YYYY-MM.
export function monthlyCollections(payments, today, count = 6) {
  const [y, m] = today.split('-').map(Number);
  const months = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push({ key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, label: MONTH_SHORT[d.getUTCMonth()], total: 0 });
  }
  (payments || []).forEach((p) => {
    const slot = months.find((x) => x.key === String(p.paid_on).slice(0, 7));
    if (slot) slot.total += p.amount_inr;
  });
  return { months, thisMonth: months[months.length - 1].total };
}

// ─── Profit ───
export const EXPENSE_CATEGORIES = [
  { key: 'rent', label: 'Rent' }, { key: 'salaries', label: 'Salaries' }, { key: 'electricity', label: 'Electricity' },
  { key: 'equipment', label: 'Equipment' }, { key: 'maintenance', label: 'Repairs' }, { key: 'marketing', label: 'Marketing' },
  { key: 'other', label: 'Other' }
];
export const PAYOUTS_CATEGORY = { key: 'payouts', label: 'Trainer PT payouts' };
export const expenseLabel = (key) => (key === 'payouts' ? PAYOUTS_CATEGORY.label : EXPENSE_CATEGORIES.find((c) => c.key === key)?.label || 'Other');

// Does an expense count in month YYYY-MM? One-off: its own month. Monthly:
// every month from its start month through its stop month (or for ever).
export function expenseInMonth(e, month) {
  const start = String(e.spent_on).slice(0, 7);
  if (!e.monthly) return start === month;
  if (month < start) return false;
  return !e.stopped_on || month <= String(e.stopped_on).slice(0, 7);
}

// Collected, spent and profit for the last `count` months ending with today's,
// oldest first. Spent = expenses (monthly ones repeat) + trainer PT payouts
// marked paid for that month. byCategory is biggest first.
export function monthlyProfit(biz, today, count = 6) {
  const { months } = monthlyCollections(biz?.payments, today, count);
  const rows = months.map((m) => {
    const cat = {};
    const items = [];
    (biz?.expenses || []).forEach((e) => {
      if (!expenseInMonth(e, m.key)) return;
      cat[e.category] = (cat[e.category] || 0) + e.amount_inr;
      items.push(e);
    });
    (biz?.payouts || []).forEach((p) => {
      if (String(p.month).slice(0, 7) === m.key && p.amount_inr > 0) cat.payouts = (cat.payouts || 0) + p.amount_inr;
    });
    const spent = Object.values(cat).reduce((a, b) => a + b, 0);
    const byCategory = Object.entries(cat).map(([key, total]) => ({ key, label: expenseLabel(key), total })).sort((a, b) => b.total - a.total);
    return { key: m.key, label: m.label, collected: m.total, spent, profit: m.total - spent, byCategory, items };
  });
  return { months: rows, thisMonth: rows[rows.length - 1] };
}

export const GYM_COLOURS = {
  blue: '#4a66c4', teal: '#1f8a9a', green: '#2e8b57', orange: '#d2551a', pink: '#b3236b'
};

// The tag a member row shows: money state wins over training health.
export function memberRowTag(client, plan) {
  if (plan?.state === 'due') return { label: 'Payment due', tone: 'amber', action: 'Collect' };
  if (plan?.state === 'frozen') return { label: `Frozen till ${shortDay(plan.freeze.endsOn)}`, tone: 'blue', action: 'Message' };
  if (plan?.state === 'expired') return { label: 'Plan ended', tone: 'red', action: 'Renew' };
  if (plan?.state === 'ends-soon') return { label: 'Ends soon', tone: 'amber', action: 'Remind' };
  return memberTag(client);
}

// ─── Leads, check-ins, trainer payday ───
export const LEAD_STAGES = [
  { key: 'new', label: 'New enquiry', tone: 'blue' },
  { key: 'trial_booked', label: 'Trial booked', tone: 'amber' },
  { key: 'trial_done', label: 'Trial done', tone: 'yellow' },
  { key: 'joined', label: 'Joined', tone: 'green' },
  { key: 'lost', label: 'Lost', tone: 'grey' }
];
export const LEAD_LOST_REASONS = [
  { key: 'too_expensive', label: 'Too expensive' }, { key: 'joined_elsewhere', label: 'Joined elsewhere' },
  { key: 'no_response', label: 'No response' }, { key: 'other', label: 'Other' }
];
export const LEAD_SOURCES = [
  { key: 'instagram', label: 'Instagram' }, { key: 'walk-in', label: 'Walk-in' },
  { key: 'referral', label: 'Referral' }, { key: 'google', label: 'Google' }, { key: 'other', label: 'Other' }
];

const IST_MS = 5.5 * 3600000;
// The India-time calendar date (YYYY-MM-DD) of an ISO timestamp.
export const istDate = (iso) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 10);
export const istTime = (iso) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(11, 16);

// Leads that joined this month (YYYY-MM of `today`) against the goal.
export function leadStats(leads, goal, today) {
  const month = today.slice(0, 7);
  const inMonth = (iso) => !!iso && istDate(iso).slice(0, 7) === month;
  const joined = (leads || []).filter((l) => l.stage === 'joined' && inMonth(l.joined_at)).length;
  const lost = (leads || []).filter((l) => l.stage === 'lost' && inMonth(l.lost_at)).length;
  const day = new Date(`${today}T00:00:00Z`);
  const daysInMonth = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
  return { joined, lost, followUps: followUpsDue(leads, today).length, goal, toGo: Math.max(0, goal - joined), daysLeft: daysInMonth - day.getUTCDate() };
}

// Leads whose follow-up day is today or already passed, oldest first. Joined
// people never need one; lost leads can have one (a win-back call).
export function followUpsDue(leads, today) {
  return (leads || [])
    .filter((l) => l.follow_up_on && l.stage !== 'joined' && String(l.follow_up_on).slice(0, 10) <= today)
    .sort((a, b) => String(a.follow_up_on).localeCompare(String(b.follow_up_on)) || String(a.name).localeCompare(String(b.name)));
}

// Who is inside now: checked in, not out, and in within the last 6 hours.
export function insideNow(checkins, nowMs = Date.now()) {
  return (checkins || []).filter((c) => !c.out_at && nowMs - Date.parse(c.in_at) < 6 * 3600000);
}

export const checkinsToday = (checkins, today) => (checkins || []).filter((c) => istDate(c.in_at) === today).length;

// Everyone in the gym right now, one row per member, with how we know:
// 'coach' (trainer's Live Log open for them), 'self' (logging their own
// sets), 'done' (saved a workout in the last 15 min) — all automatic, from
// biz.activity — or 'desk' (a manual check-in, for members without the app).
export function whoIsIn(biz, nowMs = Date.now()) {
  const out = new Map();
  for (const t of biz?.activity?.training || []) {
    const prev = out.get(t.member_id);
    if (!prev || t.source === 'coach') out.set(t.member_id, { memberId: t.member_id, how: t.source, since: t.since, auto: true });
  }
  for (const f of biz?.activity?.justFinished || []) {
    if (!out.has(f.member_id)) out.set(f.member_id, { memberId: f.member_id, how: 'done', since: f.at, auto: true });
  }
  for (const c of insideNow(biz?.checkins, nowMs)) {
    if (!out.has(c.member_id)) out.set(c.member_id, { memberId: c.member_id, how: 'desk', since: c.in_at, auto: false });
  }
  return [...out.values()].sort((a, b) => Date.parse(a.since) - Date.parse(b.since));
}

// Members who came in today: trained (any workout saved or open today) or
// were checked in at the desk. Each person counts once.
export function visitsToday(biz, today) {
  const ids = new Set(biz?.activity?.trainedToday || []);
  (biz?.activity?.training || []).forEach((t) => ids.add(t.member_id));
  (biz?.checkins || []).filter((c) => istDate(c.in_at) === today).forEach((c) => ids.add(c.member_id));
  return ids.size;
}

// "Getting busy" from 70% of capacity.
export const busyLabel = (inside, capacity) => (inside >= capacity ? 'Full' : inside >= capacity * 0.7 ? 'Getting busy' : 'Plenty of room');

// Each trainer's personal-training fees for a month (YYYY-MM) and their share.
// Fees = payments received that month against PT plans, for members the
// trainer coaches now.
export function payday(biz, clients, trainers, month, sharePct) {
  const pt = new Set((biz?.memberships || []).filter((m) => m.is_pt).map((m) => m.id));
  const coachOf = Object.fromEntries(clients.map((c) => [c.id, c.coachId]));
  const fees = {};
  (biz?.payments || []).forEach((p) => {
    if (!pt.has(p.membership_id) || String(p.paid_on).slice(0, 7) !== month) return;
    const coach = coachOf[p.member_id];
    if (coach) fees[coach] = (fees[coach] || 0) + p.amount_inr;
  });
  const paidRows = {};
  (biz?.payouts || []).forEach((r) => { if (String(r.month).slice(0, 7) === month) paidRows[r.trainer_id] = r; });
  return trainers.map((t) => {
    const f = fees[t.id] || 0;
    const payout = Math.round((f * sharePct) / 100);
    return { trainerId: t.id, name: t.name, fees: f, payout, paid: !!paidRows[t.id], paidAmount: paidRows[t.id]?.amount_inr ?? null };
  });
}

// ─── Trainer days in + high-fives (this month) ───
// today: 'in' | 'off' | null. daysIn counts this month's days marked in.
export function trainerDays(biz, trainerId, today) {
  const mine = (biz?.trainerDays || []).filter((d) => d.trainer_id === trainerId);
  const row = mine.find((d) => String(d.day).slice(0, 10) === today);
  return {
    today: row?.status || null,
    daysIn: mine.filter((d) => d.status === 'in').length,
    daysOff: mine.filter((d) => d.status === 'off').length,
    highFives: (biz?.highFives || []).filter((h) => h.trainer_id === trainerId).length
  };
}

// Live calorie board. period 'today' or 'week'. Members who burned something
// rank by calories (ties: whoever got there first), then everyone else by name.
// period: 'today' | 'week' (this Monday on) | 'lastweek' (the Monday–Sunday
// before). Sessions come from last Monday on; an older server sent this week
// only, which the weekStart check still handles.
export const LIVE_PERIODS = [
  { key: 'today', label: 'Today', text: 'today' },
  { key: 'week', label: 'This week', text: 'this week' },
  { key: 'lastweek', label: 'Last week', text: 'last week' }
];
export function inLivePeriod(live, date, period) {
  if (period === 'today') return date === live.today;
  const week = live.weekStart || '';
  if (period === 'lastweek') return !!live.lastWeekStart && date >= live.lastWeekStart && date < week;
  return date >= week;
}
// "8–14 Dec" for last week (Monday to Sunday).
export function lastWeekRange(live) {
  if (!live?.lastWeekStart) return '';
  const end = addDays(live.lastWeekStart, 6);
  const [a, b] = [shortDay(live.lastWeekStart), shortDay(end)];
  return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]}–${b}` : `${a} – ${b}`;
}

export function liveBoard(live, period, sex = 'all') {
  if (!live) return [];
  const by = {};
  for (const s of live.sessions || []) {
    if (!inLivePeriod(live, s.date, period)) continue;
    const b = by[s.memberId] || (by[s.memberId] = { kcal: 0, sessions: 0, lastAt: '' });
    b.kcal += Number(s.kcal) || 0;
    b.sessions += 1;
    if (s.at > b.lastAt) b.lastAt = s.at;
  }
  // Workouts still open (a set has been ticked, not finished): their calories
  // so far count right away, and the member shows as working out.
  const working = {};
  // A workout still open belongs to today (and this week), never last week.
  if (period !== 'lastweek') for (const w of live.inProgress || []) working[w.memberId] = w;
  return (live.members || [])
    .filter((m) => sex === 'all' || m.sex === sex)
    .map((m) => ({ id: m.id, name: m.name || 'Member', email: m.email || null, avatarUrl: m.avatarUrl || null, value: Math.round((by[m.id]?.kcal || 0) + (working[m.id]?.kcal || 0)), kcal: Math.round((by[m.id]?.kcal || 0) + (working[m.id]?.kcal || 0)), sessions: by[m.id]?.sessions || 0, lastAt: working[m.id]?.lastTickAt || by[m.id]?.lastAt || '', working: !!working[m.id], workingSets: working[m.id]?.sets || 0, withTrainer: !!working[m.id]?.withTrainer }))
    .sort((a, b) => (b.kcal - a.kcal) || (a.kcal && b.kcal ? a.lastAt.localeCompare(b.lastAt) : 0) || (b.sessions - a.sessions) || a.name.localeCompare(b.name));
}

// "Most consistent" (days trained this month) and "Most improved" (workouts
// this month vs the same days last month) for the Live board. The server sends
// only monthDays and improvement per member. Zeros are listed last, A to Z.
export const LIVE_METRICS = [
  { key: 'kcal', label: 'Calories' },
  { key: 'consistent', label: 'Most consistent', unit: 'days', empty: 'Nobody has trained this month yet.' },
  { key: 'improved', label: 'Most improved', unit: 'more workouts', empty: 'Nobody has trained more than in the same days of last month yet.' }
];
export function liveMonthBoard(live, metric, sex = 'all') {
  if (!live) return [];
  const field = metric === 'improved' ? 'improvement' : 'monthDays';
  return (live.members || [])
    .filter((m) => sex === 'all' || m.sex === sex)
    .map((m) => ({ id: m.id, name: m.name || 'Member', email: m.email || null, avatarUrl: m.avatarUrl || null, value: Number(m[field]) || 0, sessions: 0, working: false, workingSets: 0, withTrainer: false }))
    .sort((a, b) => (b.value - a.value) || a.name.localeCompare(b.name));
}

// Member counts for the Live board's All / Male / Female tabs, plus how many
// have not said (they only appear under All).
export function liveSexCounts(live) {
  const members = live?.members || [];
  const male = members.filter((m) => m.sex === 'male').length;
  const female = members.filter((m) => m.sex === 'female').length;
  return { all: members.length, male, female, unset: members.length - male - female };
}

// ─── Renewal risk ───
// Members whose plan has ended or ends soon, split by how they are training.
// 'high' = they have stopped or are slipping, so they will likely not renew
// unless the owner reaches out; 'watch' = still training, a plain reminder
// is enough. Most urgent first (ended longest ago / ends soonest).
const TRAINING_AT_RISK = ['slipping', 'quiet', 'inactive'];
export function renewalRisk(clients, plans) {
  const out = [];
  (clients || []).forEach((c) => {
    const plan = plans?.[c.id];
    if (!plan || !['ends-soon', 'expired'].includes(plan.state)) return;
    const level = TRAINING_AT_RISK.includes(c.engagement?.status) ? 'high' : 'watch';
    out.push({ client: c, plan, level });
  });
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'high' ? -1 : 1) || a.plan.daysLeft - b.plan.daysLeft);
}

// ─── New-member journey ───
// For members who joined in the last 28 days: where they are. 'waiting' =
// no workout yet, 'started' = trained but fewer than 3 times, 'hooked' = 3+
// workouts. dayN is how many days since joining (day 1 = joining day).
export const JOURNEY_DAYS = 28;
export function newMemberJourney(clients) {
  return (clients || [])
    .filter((c) => c.journey && c.journey.joinedDaysAgo < JOURNEY_DAYS)
    .map((c) => {
      const { joinedDaysAgo, firstWorkoutDay, workoutsFirst14d } = c.journey;
      const stage = firstWorkoutDay === null ? 'waiting' : workoutsFirst14d >= 3 ? 'hooked' : 'started';
      return { client: c, stage, dayN: joinedDaysAgo + 1, firstWorkoutDay, workouts: workoutsFirst14d };
    })
    .sort((a, b) => (a.stage === 'waiting' ? 0 : 1) - (b.stage === 'waiting' ? 0 : 1) || b.dayN - a.dayN);
}

// ─── Likely not to renew ───
// A plan that ends within 14 days (or ended up to 60 days ago, so long-gone
// members do not fill the list for ever) held by a member who is slipping,
// has stopped coming, or never started. Activity only: plan dates + training.
export const NOT_RENEW_DAYS = 14;
export const NOT_RENEW_ENDED_MAX = 60;
export function isLikelyNotToRenew(client, plan) {
  if (!plan || isFrozen(plan) || plan.daysLeft > NOT_RENEW_DAYS || plan.daysLeft < -NOT_RENEW_ENDED_MAX) return false;
  return TRAINING_AT_RISK.includes(client?.engagement?.status);
}

// Most urgent first: ended longest ago, then ending soonest.
export function likelyNotToRenew(clients, plans) {
  return (clients || [])
    .filter((c) => isLikelyNotToRenew(c, plans?.[c.id]))
    .map((c) => ({ client: c, plan: plans[c.id], lastWorkout: c.lastWorkout || null, status: c.engagement.status }))
    .sort((a, b) => a.plan.daysLeft - b.plan.daysLeft || a.client.name.localeCompare(b.client.name));
}

// ─── First 30 days ───
// Members who joined in the last 30 days and how far along they are: joined,
// first workout, then 4+ workouts in their first 14 days. Anyone with no first
// workout after 3 days is flagged for a nudge. Needs `journey` (owner payload).
export const FIRST_DAYS = 30;
export const NO_START_FLAG_DAYS = 3;
export const HOOKED_WORKOUTS = 4;
export function firstThirtyDays(clients) {
  const rows = (clients || [])
    .filter((c) => c.journey && c.journey.joinedDaysAgo >= 0 && c.journey.joinedDaysAgo < FIRST_DAYS)
    .map((c) => {
      const { joinedDaysAgo, firstWorkoutDay, workoutsFirst14d } = c.journey;
      const started = firstWorkoutDay !== null;
      return {
        client: c,
        dayN: joinedDaysAgo + 1,
        started,
        firstWorkoutDay,
        workouts: workoutsFirst14d,
        hooked: workoutsFirst14d >= HOOKED_WORKOUTS,
        needsNudge: !started && joinedDaysAgo >= NO_START_FLAG_DAYS,
        needsTrainer: !c.trainerName && !c.selfGuided
      };
    });
  const summary = {
    joined: rows.length,
    started: rows.filter((r) => r.started).length,
    hooked: rows.filter((r) => r.hooked).length,
    needNudge: rows.filter((r) => r.needsNudge).length
  };
  rows.sort((a, b) => (b.needsNudge - a.needsNudge) || (b.dayN - a.dayN) || a.client.name.localeCompare(b.client.name));
  return { rows, summary };
}

// ─── Reports page helpers ───
const hourNum = (h) => (h % 12 === 0 ? 12 : h % 12);
const hourAmPm = (h) => (h % 24 < 12 ? 'AM' : 'PM');
// "6-8 PM", "11 AM-1 PM"
export const hourSpan = (from, len = 2) => {
  const to = from + len;
  return hourAmPm(from) === hourAmPm(to) ? `${hourNum(from)}-${hourNum(to)} ${hourAmPm(to)}` : `${hourNum(from)} ${hourAmPm(from)}-${hourNum(to)} ${hourAmPm(to)}`;
};
// One line from the Monday-first 7x24 grid: the busiest and quietest 2-hour
// windows (6 AM to 10 PM) for weekdays and weekends, compared per day so a
// 5-day group does not beat a 2-day one by size alone. null when too little data.
export function peakTakeaway(grid, total = 0) {
  if (!grid || total < 5) return null;
  const groups = [{ label: 'weekdays', rows: [0, 1, 2, 3, 4] }, { label: 'weekends', rows: [5, 6] }];
  const windows = [];
  for (const g of groups) {
    for (let h = 6; h <= 20; h += 1) {
      const sum = g.rows.reduce((s, r) => s + (grid[r]?.[h] || 0) + (grid[r]?.[h + 1] || 0), 0);
      windows.push({ label: g.label, from: h, perDay: sum / g.rows.length });
    }
  }
  const best = windows.reduce((a, b) => (b.perDay > a.perDay ? b : a));
  const worst = windows.reduce((a, b) => (b.perDay < a.perDay ? b : a));
  if (best.perDay === worst.perDay) return null;
  return `Busiest: ${best.label} ${hourSpan(best.from)}; quietest: ${worst.label} ${hourSpan(worst.from)}.`;
}

// "+12%", "-8%", "new" (nothing last month), "same".
export function trendLabel(change, lastMonth) {
  if (change === null || change === undefined) return lastMonth ? '' : 'new';
  if (change === 0) return 'same';
  return `${change > 0 ? '+' : ''}${change}%`;
}

export const monthName = (key) => `${MONTH_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;
