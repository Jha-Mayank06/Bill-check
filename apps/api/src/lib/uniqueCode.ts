import { Tx } from './db';
import { istDay } from './time';

/**
 * Next Unique ID for a bill: BC-YYMMDD-XXXX (IST date + daily sequence).
 * The upsert takes a row lock on today's counter, so concurrent calls never collide.
 */
export async function nextUniqueCode(tx: Tx, now = new Date()): Promise<string> {
  const { yyyy, mm, dd } = istDay(now);
  const day = new Date(Date.UTC(yyyy, mm - 1, dd));
  const rows = await tx.$queryRaw<{ last_seq: number }[]>`
    INSERT INTO daily_counters (day, last_seq) VALUES (${day}::date, 1)
    ON CONFLICT (day) DO UPDATE SET last_seq = daily_counters.last_seq + 1
    RETURNING last_seq`;
  const seq = rows[0].last_seq;
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `BC-${String(yyyy).slice(2)}${p2(mm)}${p2(dd)}-${String(seq).padStart(4, '0')}`;
}
