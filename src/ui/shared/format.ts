import type {DateOnly} from '../../core/todo/codec';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parts(d: DateOnly) {
  const [y, m, day] = d.split('-').map(Number);
  return {y, m, day, weekday: new Date(Date.UTC(y, m - 1, day)).getUTCDay()};
}

/** "Today", "Dec 18", or an em dash for no date. */
export function formatDue(due: DateOnly | null, today: DateOnly): string {
  if (!due) return '—';
  if (due === today) return 'Today';
  const {y, m, day} = parts(due);
  const sameYear = y === parts(today).y;
  return sameYear ? `${MONTHS[m - 1]} ${day}` : `${MONTHS[m - 1]} ${day}, ${y}`;
}

/** "Fri, Dec 18, 2026" */
export function formatLongDate(d: DateOnly): string {
  const {y, m, day, weekday} = parts(d);
  return `${DAYS[weekday]}, ${MONTHS[m - 1]} ${day}, ${y}`;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatTime(d: Date): string {
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
}

export function formatDateTime(iso: string, today: DateOnly): string {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const date = day === today ? 'Today' : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  return `${date}, ${formatTime(d)}`;
}

export function plural(n: number, one: string, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}
