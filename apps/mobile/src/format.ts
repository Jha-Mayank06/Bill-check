import { BillStatus } from './api';

const IST = 'Asia/Kolkata';

/** "11 Dec, 2:19 PM" (adds the year if it isn't this year) */
export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString('en-IN', {
    timeZone: IST,
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function fmtTime(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true });
}

export function fmtDuration(minutes: number | null | undefined) {
  if (minutes == null) return '—';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function sinceText(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return fmtDateTime(iso);
}

export function fmtMoney(n: number | undefined) {
  if (n == null) return '';
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function fmtPhone(p: string | null) {
  if (!p) return null;
  const d = p.replace(/^\+91/, '');
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : p;
}

/** Start of today in IST, as an ISO string */
export function startOfTodayIST() {
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60000);
  const start = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60000;
  return new Date(start).toISOString();
}

export const STATUS_LABEL: Record<BillStatus, string> = {
  CREATED: 'New',
  ASSIGNED: 'Driver assigned',
  LOADED: 'Loaded',
  LEFT: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function itemsSummary(items: { name: string; qty: number; unit?: string | null }[]) {
  if (!items.length) return '';
  const first = `${items[0].qty} ${items[0].unit ?? ''} ${items[0].name}`.replace(/\s+/g, ' ');
  return items.length > 1 ? `${first} + ${items.length - 1} more` : first;
}

/** Who drives this bill: our driver, or a hired / outside one. */
export function driverName(b: { driver: { name: string } | null; hiredDriver: { name: string } | null }) {
  return b.driver?.name ?? (b.hiredDriver ? `${b.hiredDriver.name} (hired)` : null);
}
