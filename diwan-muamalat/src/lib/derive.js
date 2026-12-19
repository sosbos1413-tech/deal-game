// حسابات مشتركة بين الشاشات.
import { todayIso, daysBetween, weekStart, addDays } from './hijri.js';
import { lastMove, staleTxs } from './model.js';

export function openAlerts(alerts) {
  return Object.values(alerts).filter((a) => !a.done && a.due);
}

/** المهل خلال days يوماً (والمتأخرة)، مرتبة بالأقرب. */
export function upcomingAlerts(alerts, days = 14, today = todayIso()) {
  return openAlerts(alerts)
    .filter((a) => daysBetween(today, a.due) <= days)
    .sort((a, b) => a.due.localeCompare(b.due));
}

export function urgentCount(state, today = todayIso()) {
  const s = state.settings;
  const a = openAlerts(state.alert).filter((x) => daysBetween(today, x.due) <= s.urgentDays).length;
  return a + staleTxs(state.tx, s.waitDays, today).length;
}

export function sortByMove(list) {
  return [...list].sort((a, b) => (lastMove(b)?.date || '').localeCompare(lastMove(a)?.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function sortOldestFirst(list) {
  return [...list].sort((a, b) => (lastMove(a)?.date || '').localeCompare(lastMove(b)?.date || ''));
}

/** حدود أسبوع العمل (الأحد إلى السبت) الذي يقع فيه التاريخ. */
export function weekRange(iso) {
  const from = weekStart(iso);
  return { from, to: addDays(from, 6) };
}

export const inRange = (iso, r) => iso && iso >= r.from && iso <= r.to;

/** تواريخ بلا عناوين: لتنبيه الخلفية دون كشف أي تفاصيل. */
export function scheduleDates(state) {
  const out = openAlerts(state.alert).map((a) => ({ due: a.due, k: 'a' }));
  for (const t of Object.values(state.tx)) {
    if (t.stage === 'awaiting' || t.stage === 'deputy') {
      const m = lastMove(t);
      if (m?.date) out.push({ due: addDays(m.date, state.settings.waitDays), k: 's' });
    }
  }
  return out;
}
