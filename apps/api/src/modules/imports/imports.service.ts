import { Prisma } from '@prisma/client';
import { ImportBill, ImportPayload, normalizeIndianMobile } from '@bill-check/shared';
import { config, importBranches } from '../../config';
import { prisma } from '../../lib/db';
import { nextUniqueCode } from '../../lib/uniqueCode';

/** BUSY fields kept on the bill. They may change in BUSY until a driver loads the goods. */
function busyFields(b: ImportBill) {
  return {
    branch: b.branch.toUpperCase(),
    billedAt: new Date(b.billedAt),
    partyName: b.partyName,
    partyPhone: normalizeIndianMobile(b.partyPhone),
    address: b.address || null,
    salesman: b.salesman || null,
    vehicleNo: (b.vehicleNo || '').toUpperCase(),
    items: b.items as unknown as Prisma.InputJsonValue,
    grandTotal: b.grandTotal ?? null,
    sourceRef: b.sourceRef || null,
  };
}

const EDITABLE_STATUSES = ['CREATED', 'ASSIGNED'];

/** JSON with sorted keys, since Postgres jsonb does not keep key order. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

function changedKeys(existing: Record<string, unknown>, next: Record<string, unknown>) {
  const norm = (v: unknown) =>
    v instanceof Date ? v.toISOString() : v instanceof Prisma.Decimal ? String(Number(v)) : stable(v);
  return Object.keys(next).filter((k) => norm(existing[k]) !== norm(next[k]));
}

export async function importBills(payload: ImportPayload) {
  const branches = importBranches();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const skippedReasons: { billNo: string; reason: string }[] = [];

  for (const b of payload.bills) {
    const branch = b.branch.toUpperCase();
    if (!b.vehicleNo || !b.vehicleNo.trim()) {
      skipped++;
      skippedReasons.push({ billNo: b.billNo, reason: 'NO_VEHICLE_NO' });
      continue;
    }
    if (branches.length && !branches.includes(branch)) {
      skipped++;
      skippedReasons.push({ billNo: b.billNo, reason: 'BRANCH_NOT_ENABLED' });
      continue;
    }
    const data = busyFields(b);
    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${b.billNo}))`;
      const existing = await tx.bill.findUnique({ where: { billNo: b.billNo } });
      if (!existing) {
        const bill = await tx.bill.create({
          data: { ...data, billNo: b.billNo, uniqueCode: await nextUniqueCode(tx) },
        });
        await tx.billEvent.create({
          data: { billId: bill.id, actorId: null, event: 'CREATED', meta: { source: 'BUSY' } },
        });
        return 'created' as const;
      }
      if (!EDITABLE_STATUSES.includes(existing.status)) return 'skipped' as const;
      const changed = changedKeys(existing as unknown as Record<string, unknown>, data);
      if (!changed.length) return 'same' as const;
      await tx.bill.update({ where: { id: existing.id }, data });
      await tx.billEvent.create({
        data: {
          billId: existing.id,
          actorId: null,
          event: 'EDITED',
          meta: { source: 'BUSY', fields: changed },
        },
      });
      return 'updated' as const;
    });
    if (outcome === 'created') created++;
    else if (outcome === 'updated') updated++;
    else if (outcome === 'skipped') skipped++;
  }

  await prisma.importRun.create({
    data: {
      agentVersion: payload.agentVersion ?? null,
      received: payload.bills.length,
      created,
      updated,
      skipped,
    },
  });
  return { received: payload.bills.length, created, updated, skipped, skippedReasons };
}

export async function importStatus() {
  const last = await prisma.importRun.findFirst({ orderBy: { receivedAt: 'desc' } });
  const staleAfterMs = config().IMPORT_STALE_MINUTES * 60_000;
  const minutesAgo = last ? Math.floor((Date.now() - last.receivedAt.getTime()) / 60000) : null;
  return {
    lastImportAt: last?.receivedAt ?? null,
    minutesAgo,
    stale: !last || Date.now() - last.receivedAt.getTime() > staleAfterMs,
    staleAfterMinutes: config().IMPORT_STALE_MINUTES,
    lastRun: last
      ? { received: last.received, created: last.created, updated: last.updated, skipped: last.skipped }
      : null,
  };
}
