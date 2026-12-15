/**
 * Demo mode: the whole app runs on sample data in memory, with the same rules as the server.
 * Used for previews and staff training. Nothing is saved.
 */
import { Api, ApiError, AssignInput, Bill, BillEvent, BillStatus, Item, Person, Role, User } from './types';

const DEMO_PASSWORD = 'demo1234';
const min = 60_000;
const ago = (m: number) => new Date(Date.now() - m * min).toISOString();
let idSeq = 1;
const nid = () => `demo-${idSeq++}`;

const users: (User & { password: string })[] = [
  { id: 'u-adm', empId: 'ADM001', name: 'Anand (Owner)', phone: '+919800000001', role: 'ADMIN', mustChangePassword: false, isActive: true, password: DEMO_PASSWORD },
  { id: 'u-csh', empId: 'CSH001', name: 'Priya (Counter)', phone: '+919800000002', role: 'CASHIER', mustChangePassword: false, isActive: true, password: DEMO_PASSWORD },
  { id: 'u-drv1', empId: 'DRV001', name: 'Ramesh Yadav', phone: '+919800000003', role: 'DRIVER', mustChangePassword: false, isActive: true, password: DEMO_PASSWORD },
  { id: 'u-drv2', empId: 'DRV002', name: 'Suresh Paswan', phone: '+919800000004', role: 'DRIVER', mustChangePassword: false, isActive: true, password: DEMO_PASSWORD },
];
const person = (id: string | null): Person | null => {
  const u = users.find((x) => x.id === id);
  return u ? { id: u.id, empId: u.empId, name: u.name } : null;
};

interface Row {
  id: string;
  uniqueCode: string;
  billNo: string;
  billedAt: string;
  partyName: string;
  partyPhone: string | null;
  address: string | null;
  salesman: string | null;
  vehicleNo: string;
  tripVehicleNo: string | null;
  vehicleHired: boolean;
  hiredDriverName: string | null;
  hiredDriverPhone: string | null;
  linkUntil: string | null;
  items: Item[];
  grandTotal: number;
  status: BillStatus;
  driverId: string | null;
  assignedById: string | null;
  createdAt: string;
  assignedAt: string | null;
  loadedAt: string | null;
  leftAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  closedWithoutProofReason: string | null;
  proof: { photo: string; signature: string; receivedByName: string | null; at: string } | null;
  events: BillEvent[];
}

let codeSeq = 0;
function makeBill(p: {
  no: number; party: string; phone: string | null; address: string; items: Item[]; total: number;
  billedMin: number; status: BillStatus; driver?: string; steps?: number[]; vehicle?: string;
  hired?: { name: string; phone: string; vehicle: string };
}): Row {
  codeSeq++;
  const d = new Date();
  const code = `BC-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(codeSeq).padStart(4, '0')}`;
  const [assignM, loadM, leftM, delM] = p.steps ?? [];
  const order: BillStatus[] = ['CREATED', 'ASSIGNED', 'LOADED', 'LEFT', 'DELIVERED'];
  const reached = (s: BillStatus) => order.indexOf(p.status) >= order.indexOf(s);
  const row: Row = {
    id: nid(),
    uniqueCode: code,
    billNo: `PRS/${p.no}/2026-27`,
    billedAt: ago(p.billedMin),
    partyName: p.party,
    partyPhone: p.phone,
    address: p.address,
    salesman: 'Amit',
    vehicleNo: p.vehicle ?? 'BR01GF7839',
    tripVehicleNo: p.hired?.vehicle ?? null,
    vehicleHired: !!p.hired,
    hiredDriverName: p.hired?.name ?? null,
    hiredDriverPhone: p.hired?.phone ?? null,
    linkUntil: null,
    items: p.items,
    grandTotal: p.total,
    status: p.status,
    driverId: reached('ASSIGNED') && !p.hired ? p.driver ?? 'u-drv1' : null,
    assignedById: reached('ASSIGNED') ? 'u-csh' : null,
    createdAt: ago(p.billedMin - 1),
    assignedAt: reached('ASSIGNED') ? ago(assignM ?? p.billedMin - 5) : null,
    loadedAt: reached('LOADED') ? ago(loadM ?? p.billedMin - 15) : null,
    leftAt: reached('LEFT') ? ago(leftM ?? p.billedMin - 25) : null,
    deliveredAt: reached('DELIVERED') ? ago(delM ?? p.billedMin - 70) : null,
    cancelledAt: null,
    cancelReason: null,
    closedWithoutProofReason: null,
    proof: null,
    events: [],
  };
  const ev = (event: string, actor: string | null, at: string | null, meta?: Record<string, unknown>) => {
    if (!at) return;
    const a = users.find((u) => u.id === actor);
    row.events.push({ id: nid(), event, actor: a ? { id: a.id, empId: a.empId, name: a.name, role: a.role } : null, createdAt: at, meta: meta ?? null });
  };
  ev('CREATED', null, row.createdAt, { source: 'BUSY' });
  ev('ASSIGNED', 'u-csh', row.assignedAt, { toDriverName: person(row.driverId)?.name ?? p.hired?.name });
  ev('LOADED', p.hired ? 'u-csh' : row.driverId, row.loadedAt);
  ev('LEFT', p.hired ? 'u-csh' : row.driverId, row.leftAt);
  if (row.deliveredAt) {
    ev('DELIVERED', row.driverId, row.deliveredAt);
    row.proof = { photo: SAMPLE_PHOTO, signature: SAMPLE_SIGNATURE, receivedByName: p.party.split(' ')[0], at: row.deliveredAt };
  }
  return row;
}

const SAMPLE_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#d6d3d1"/><rect x="60" y="120" width="120" height="110" fill="#a16207"/><rect x="190" y="90" width="150" height="140" fill="#b45309"/><text x="200" y="280" font-size="18" text-anchor="middle" fill="#44403c" font-family="sans-serif">Sample delivery photo</text></svg>`,
  );
const SAMPLE_SIGNATURE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" fill="#fff"/><path d="M40 110 C 80 40, 110 140, 150 80 S 220 60, 240 110 S 320 70, 360 90" stroke="#111" stroke-width="3" fill="none"/></svg>`,
  );

const tile = (name: string, qty: number, unit = 'BOX'): Item => ({ name, qty, unit, godown: 'PARSA' });

const bills: Row[] = [
  makeBill({ no: 7731, party: 'Ravi Kumar', phone: '+919876543210', address: 'Ward 4, Main Road, Parsa', items: [tile('Kajaria Tile 600x600 Glossy', 24), tile('Tile Adhesive 20kg', 6, 'BAG')], total: 45210, billedMin: 6, status: 'CREATED' }),
  makeBill({ no: 7730, party: 'Sunita Devi', phone: '+919123456780', address: 'Near Durga Mandir, Parsa Bazar', items: [tile('Makrana White Marble', 180, 'SQFT')], total: 61200, billedMin: 14, status: 'CREATED', vehicle: 'BR01HC2210' }),
  makeBill({ no: 7728, party: 'Mohd. Irfan', phone: '+919934455667', address: 'Station Road, Parsa', items: [tile('Kajaria Floor Tile 800x800', 40)], total: 98400, billedMin: 35, status: 'ASSIGNED', driver: 'u-drv1', steps: [20], vehicle: 'BR01HC2210' }),
  makeBill({ no: 7725, party: 'Shree Ram Constructions', phone: '+919431112233', address: 'Site: New Colony, Block B, Parsa', items: [tile('Granite Black Galaxy', 220, 'SQFT'), tile('Kajaria Wall Tile 300x450', 30)], total: 142500, billedMin: 70, status: 'LOADED', driver: 'u-drv1', steps: [60, 40] }),
  makeBill({ no: 7722, party: 'Anil Singh', phone: '+919709988776', address: 'Gandhi Chowk, Parsa', items: [tile('Kajaria Tile 600x1200', 18)], total: 52300, billedMin: 120, status: 'LEFT', driver: 'u-drv2', steps: [110, 95, 80], vehicle: 'BR01GF7839' }),
  makeBill({ no: 7724, party: 'Rajesh Builders', phone: '+919835544332', address: 'Near Block Office, Parsa', items: [tile('Makrana White Marble', 320, 'SQFT'), tile('Granite Steel Grey', 90, 'SQFT')], total: 176400, billedMin: 90, status: 'LOADED', steps: [75, 50], vehicle: 'BR01GF7839', hired: { name: 'Sonu (Raju Transport)', phone: '+919771122334', vehicle: 'BR06GA1234' } }),
  makeBill({ no: 7719, party: 'Geeta Kumari', phone: '+919801234567', address: 'Mahavir Nagar, Parsa', items: [tile('Kota Stone', 150, 'SQFT')], total: 27800, billedMin: 240, status: 'DELIVERED', driver: 'u-drv1', steps: [230, 215, 200, 150] }),
  makeBill({ no: 7716, party: 'Vikas Hardware', phone: '+919572233445', address: 'Bus Stand Road, Parsa', items: [tile('Kajaria Tile 600x600 Matt', 50)], total: 88900, billedMin: 300, status: 'DELIVERED', driver: 'u-drv2', steps: [290, 280, 270, 215], vehicle: 'BR01HC2210' }),
];

let lastNewBill = Date.now();
function maybeNewBillFromBusy() {
  // Every 3 minutes a new bill "arrives" from BUSY, so the preview feels live.
  if (Date.now() - lastNewBill < 3 * min) return;
  lastNewBill = Date.now();
  const no = 7731 + bills.filter((b) => b.status === 'CREATED').length + Math.floor(Math.random() * 50);
  bills.unshift(makeBill({ no, party: 'Walk-in Customer', phone: '+919811122233', address: 'Parsa', items: [tile('Kajaria Tile 600x600 Glossy', 12)], total: 18900, billedMin: 0, status: 'CREATED' }));
}

function serialize(r: Row, viewer: User): Bill {
  const mins = (a: string | null, b: string | null) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / min) : null);
  return {
    id: r.id, uniqueCode: r.uniqueCode, billNo: r.billNo, branch: 'PRS', billedAt: r.billedAt,
    partyName: r.partyName, partyPhone: r.partyPhone, address: r.address, salesman: r.salesman,
    vehicleNo: r.tripVehicleNo ?? r.vehicleNo, busyVehicleNo: r.vehicleNo, vehicleHired: r.vehicleHired, items: r.items,
    grandTotal: viewer.role === 'ADMIN' ? r.grandTotal : undefined,
    status: r.status, driver: person(r.driverId), assignedBy: person(r.assignedById),
    hiredDriver: r.hiredDriverName ? { name: r.hiredDriverName, phone: r.hiredDriverPhone } : null,
    deliveryLinkActive: viewer.role !== 'DRIVER' && !!r.linkUntil && Date.parse(r.linkUntil) > Date.now(),
    deliveryLinkExpiresAt: viewer.role !== 'DRIVER' ? r.linkUntil : null,
    createdAt: r.createdAt, assignedAt: r.assignedAt, loadedAt: r.loadedAt, leftAt: r.leftAt,
    deliveredAt: r.deliveredAt, cancelledAt: r.cancelledAt, cancelReason: r.cancelReason,
    closedWithoutProofReason: r.closedWithoutProofReason,
    proof: r.proof ? { photoUrl: r.proof.photo, signatureUrl: r.proof.signature, receivedByName: r.proof.receivedByName, uploadedAt: r.proof.at } : null,
    totalMinutes: mins(r.billedAt, r.deliveredAt),
    travelMinutes: mins(r.leftAt, r.deliveredAt),
  };
}

const wait = () => new Promise((r) => setTimeout(r, 250));

export function createDemoApi(): Api {
  let me: User | null = null;
  const need = (...roles: Role[]) => {
    if (!me) throw new ApiError(401, 'UNAUTHORIZED', 'Please log in again');
    if (roles.length && !roles.includes(me.role)) throw new ApiError(403, 'FORBIDDEN', 'You are not allowed to do this');
    return me;
  };
  const find = (id: string) => {
    const viewer = need();
    const b = bills.find((x) => x.id === id);
    if (!b || (viewer.role === 'DRIVER' && b.driverId !== viewer.id)) throw new ApiError(404, 'NOT_FOUND', 'Bill not found');
    return b;
  };
  /** Driver steps: our driver on their own lot, or staff for a hired driver (no account). */
  const stepBill = (id: string) => {
    const viewer = need();
    const b = find(id);
    if (viewer.role !== 'DRIVER' && !b.hiredDriverName) throw new ApiError(403, 'FORBIDDEN', 'Only the assigned driver can do this step');
    return b;
  };
  const final = (b: Row) => {
    if (b.status === 'DELIVERED' || b.status === 'CANCELLED') throw new ApiError(409, 'BILL_FINALIZED', `This bill is already ${b.status.toLowerCase()}`);
  };
  const event = (b: Row, name: string, meta?: Record<string, unknown>) => {
    const a = need();
    b.events.push({ id: nid(), event: name, actor: { id: a.id, empId: a.empId, name: a.name, role: a.role }, meta: meta ?? null, createdAt: new Date().toISOString() });
  };
  const pub = (u: User & { password?: string }): User => {
    const { password: _p, ...rest } = u;
    return rest;
  };

  return {
    demo: true,
    async login(empId, password) {
      await wait();
      const u = users.find((x) => x.empId === empId.trim().toUpperCase());
      if (!u || u.password !== password) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong Emp ID or password');
      if (!u.isActive) throw new ApiError(401, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
      me = pub(u);
      return me;
    },
    async restore() {
      return null;
    },
    async logout() {
      me = null;
    },
    async changePassword(current, next) {
      const u = users.find((x) => x.id === need().id)!;
      if (u.password !== current) throw new ApiError(400, 'WRONG_PASSWORD', 'Current password is wrong');
      u.password = next;
      u.mustChangePassword = false;
      me = pub(u);
      return me;
    },

    async listBills(q) {
      await wait();
      const viewer = need();
      maybeNewBillFromBusy();
      let rows = bills.filter((b) => viewer.role !== 'DRIVER' || b.driverId === viewer.id);
      if (q.status) rows = rows.filter((b) => b.status === q.status);
      if (q.active === true) rows = rows.filter((b) => b.status !== 'DELIVERED' && b.status !== 'CANCELLED');
      if (q.from) rows = rows.filter((b) => b.billedAt >= q.from!);
      if (q.q) {
        const s = q.q.toLowerCase();
        rows = rows.filter((b) => [b.billNo, b.uniqueCode, b.partyName, b.partyPhone ?? '', b.vehicleNo, b.tripVehicleNo ?? '', b.hiredDriverName ?? ''].some((v) => v.toLowerCase().includes(s)));
      }
      rows = [...rows].sort((a, b) => b.billedAt.localeCompare(a.billedAt));
      return { data: rows.map((r) => serialize(r, viewer)), total: rows.length, page: 1, limit: 100 };
    },
    async getBill(id) {
      await wait();
      return serialize(find(id), need());
    },
    async billEvents(id) {
      return [...find(id).events];
    },
    async assign(id, input: AssignInput) {
      need('ADMIN', 'CASHIER');
      const b = find(id);
      final(b);
      if (b.status === 'LEFT') throw new ApiError(409, 'BILL_INVALID_STATUS', 'The load has already left');
      if (!!input.driverId === !!input.hiredDriver) throw new ApiError(400, 'VALIDATION', 'Choose one of our drivers or enter a hired driver');
      let name: string;
      if (input.driverId) {
        const d = users.find((u) => u.id === input.driverId && u.role === 'DRIVER' && u.isActive);
        if (!d) throw new ApiError(400, 'INVALID_DRIVER', 'Choose an active driver');
        name = d.name;
      } else {
        const h = input.hiredDriver!;
        if (h.name.trim().length < 2) throw new ApiError(400, 'VALIDATION', "Enter the driver's name");
        if (!/^[6-9]\d{9}$/.test(h.phone.replace(/\D/g, '').slice(-10))) throw new ApiError(400, 'VALIDATION', 'Enter a 10-digit mobile number');
        name = h.name.trim();
      }
      const vehicle = input.vehicleNo ? input.vehicleNo.toUpperCase().replace(/[\s-]/g, '') : null;
      if (vehicle !== null && vehicle.length < 4) throw new ApiError(400, 'VALIDATION', 'Enter the vehicle number');
      const re = b.driverId !== null || b.hiredDriverName !== null;
      Object.assign(b, {
        status: 'ASSIGNED', driverId: input.driverId ?? null,
        hiredDriverName: input.hiredDriver ? name : null,
        hiredDriverPhone: input.hiredDriver ? `+91${input.hiredDriver.phone.replace(/\D/g, '').slice(-10)}` : null,
        tripVehicleNo: vehicle && vehicle !== b.vehicleNo ? vehicle : null,
        vehicleHired: !!input.vehicleHired,
        assignedById: need().id, assignedAt: new Date().toISOString(), loadedAt: null, linkUntil: null,
      });
      event(b, re ? 'REASSIGNED' : 'ASSIGNED', { toDriverName: name, vehicleNo: b.tripVehicleNo ?? b.vehicleNo, vehicleHired: b.vehicleHired });
      return serialize(b, need());
    },
    async deliveryLink(id) {
      need('ADMIN', 'CASHIER');
      const b = find(id);
      final(b);
      if (!b.hiredDriverName) throw new ApiError(400, 'NOT_HIRED_DRIVER', 'Delivery links are only for hired / outside drivers');
      if (b.status === 'CREATED') throw new ApiError(409, 'BILL_INVALID_STATUS', 'Assign the driver first');
      b.linkUntil = new Date(Date.now() + 48 * 60 * min).toISOString();
      event(b, 'LINK_SENT', { to: b.hiredDriverName });
      return { url: `https://billcheck.example.com/d/${nid().replace(/-/g, '').slice(0, 32)}`, expiresAt: b.linkUntil, bill: serialize(b, need()) };
    },
    async loaded(id) {
      const b = stepBill(id);
      if (b.status === 'ASSIGNED') {
        Object.assign(b, { status: 'LOADED', loadedAt: new Date().toISOString() });
        event(b, 'LOADED');
      }
      return serialize(b, need());
    },
    async left(id) {
      const b = stepBill(id);
      if (b.status === 'ASSIGNED') throw new ApiError(409, 'BILL_INVALID_STATUS', 'Mark the bill loaded first');
      if (b.status === 'LOADED') {
        Object.assign(b, { status: 'LEFT', leftAt: new Date().toISOString() });
        event(b, 'LEFT');
      }
      return serialize(b, need());
    },
    async deliver(id, photo, signature, receivedByName) {
      await wait();
      const b = stepBill(id);
      if (b.status !== 'LEFT' && b.status !== 'DELIVERED') throw new ApiError(409, 'BILL_INVALID_STATUS', 'Mark the bill left first');
      if (b.status === 'LEFT') {
        const now = new Date().toISOString();
        Object.assign(b, { status: 'DELIVERED', deliveredAt: now });
        b.proof = { photo: photo.previewUri ?? photo.uri, signature: signature.previewUri ?? signature.uri, receivedByName: receivedByName || null, at: now };
        event(b, 'DELIVERED', { proof: 'photo+signature' });
      }
      return serialize(b, need());
    },
    async cancel(id, reason) {
      const viewer = need('ADMIN', 'CASHIER');
      const b = find(id);
      final(b);
      if (viewer.role === 'CASHIER' && !['CREATED', 'ASSIGNED'].includes(b.status)) {
        throw new ApiError(403, 'FORBIDDEN', 'Only Admin can cancel a bill after it is loaded');
      }
      Object.assign(b, { status: 'CANCELLED', cancelledAt: new Date().toISOString(), cancelReason: reason, linkUntil: null });
      event(b, 'CANCELLED', { reason });
      return serialize(b, viewer);
    },
    async closeWithoutProof(id, reason) {
      const viewer = need('ADMIN');
      const b = find(id);
      final(b);
      if (b.status === 'CREATED') throw new ApiError(409, 'BILL_INVALID_STATUS', 'Assign a driver first');
      Object.assign(b, { status: 'DELIVERED', deliveredAt: new Date().toISOString(), closedWithoutProofReason: reason, linkUntil: null });
      event(b, 'CLOSED_WITHOUT_PROOF', { reason });
      return serialize(b, viewer);
    },
    proofSource: (url) => ({ uri: url }),

    async importStatus() {
      need('ADMIN', 'CASHIER');
      const m = Math.floor((Date.now() - lastNewBill) / min) % 3;
      return { lastImportAt: ago(m), minutesAgo: m, stale: false, staleAfterMinutes: 15 };
    },
    async drivers() {
      need('ADMIN', 'CASHIER');
      return users.filter((u) => u.role === 'DRIVER' && u.isActive).map((u) => person(u.id)!);
    },
    async listUsers() {
      need('ADMIN');
      return users.map(pub);
    },
    async createUser(u) {
      need('ADMIN');
      const empId = u.empId.trim().toUpperCase();
      if (users.some((x) => x.empId === empId)) throw new ApiError(409, 'EMP_ID_TAKEN', 'This Emp ID is already used');
      const created = { id: nid(), empId, name: u.name, phone: u.phone || null, role: u.role, mustChangePassword: true, isActive: true, password: u.tempPassword };
      users.push(created);
      return pub(created);
    },
    async updateUser(id, patch) {
      need('ADMIN');
      const u = users.find((x) => x.id === id);
      if (!u) throw new ApiError(404, 'NOT_FOUND', 'User not found');
      if (id === me?.id && patch.isActive === false) throw new ApiError(400, 'SELF_DEACTIVATE', 'You cannot deactivate your own account');
      Object.assign(u, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
      return pub(u);
    },
    async resetPassword(id, tempPassword) {
      need('ADMIN');
      const u = users.find((x) => x.id === id);
      if (!u) throw new ApiError(404, 'NOT_FOUND', 'User not found');
      Object.assign(u, { password: tempPassword, mustChangePassword: true });
      return pub(u);
    },
  };
}

export const DEMO_ACCOUNTS = [
  { label: 'Owner / Admin', empId: 'ADM001' },
  { label: 'Cashier', empId: 'CSH001' },
  { label: 'Driver', empId: 'DRV001' },
];
export { DEMO_PASSWORD };
