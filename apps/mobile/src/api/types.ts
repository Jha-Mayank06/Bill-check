export type Role = 'ADMIN' | 'CASHIER' | 'DRIVER';
export type BillStatus = 'CREATED' | 'ASSIGNED' | 'LOADED' | 'LEFT' | 'DELIVERED' | 'CANCELLED';

export interface User {
  id: string;
  empId: string;
  name: string;
  phone: string | null;
  role: Role;
  mustChangePassword: boolean;
  isActive: boolean;
}

export interface Person {
  id: string;
  empId: string;
  name: string;
}

export interface Item {
  name: string;
  qty: number;
  unit?: string | null;
  godown?: string | null;
}

export interface Bill {
  id: string;
  uniqueCode: string;
  billNo: string;
  branch: string;
  billedAt: string;
  partyName: string;
  partyPhone: string | null;
  address: string | null;
  salesman: string | null;
  /** Vehicle for this trip (chosen at assign), else BUSY's */
  vehicleNo: string;
  busyVehicleNo: string;
  vehicleHired: boolean;
  items: Item[];
  grandTotal?: number;
  status: BillStatus;
  driver: Person | null;
  /** Outside driver with no account (driver is null then) */
  hiredDriver: { name: string; phone: string | null } | null;
  deliveryLinkActive?: boolean;
  deliveryLinkExpiresAt?: string | null;
  assignedBy: Person | null;
  createdAt: string;
  assignedAt: string | null;
  loadedAt: string | null;
  leftAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  closedWithoutProofReason: string | null;
  proof: {
    photoUrl: string;
    signatureUrl: string;
    receivedByName: string | null;
    uploadedAt: string;
  } | null;
  totalMinutes: number | null;
  travelMinutes: number | null;
}

export interface BillEvent {
  id: string;
  event: string;
  meta: Record<string, unknown> | null;
  actor: (Person & { role: Role }) | null;
  createdAt: string;
}

export interface ImportStatus {
  lastImportAt: string | null;
  minutesAgo: number | null;
  stale: boolean;
  staleAfterMinutes: number;
}

export interface BillQuery {
  status?: BillStatus;
  active?: boolean;
  from?: string;
  q?: string;
  limit?: number;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export interface LocalFile {
  uri: string;
  /** Only in demo mode on web, where files can't be uploaded */
  previewUri?: string;
}

/** One of our drivers (driverId) or a hired / outside driver. The vehicle is chosen per trip. */
export interface AssignInput {
  driverId?: string;
  hiredDriver?: { name: string; phone: string };
  vehicleNo?: string;
  vehicleHired?: boolean;
}

export interface NewStaff {
  name: string;
  phone?: string;
  role: Role;
  empId: string;
  tempPassword: string;
}

export interface Api {
  readonly demo: boolean;
  login(empId: string, password: string): Promise<User>;
  restore(): Promise<User | null>;
  logout(): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<User>;

  listBills(q: BillQuery): Promise<Page<Bill>>;
  getBill(id: string): Promise<Bill>;
  billEvents(id: string): Promise<BillEvent[]>;
  assign(id: string, input: AssignInput): Promise<Bill>;
  /** New one-time delivery link for a hired driver (sent on WhatsApp) */
  deliveryLink(id: string): Promise<{ url: string; expiresAt: string; bill: Bill }>;
  loaded(id: string): Promise<Bill>;
  left(id: string): Promise<Bill>;
  deliver(id: string, photo: LocalFile, signature: LocalFile, receivedByName?: string): Promise<Bill>;
  cancel(id: string, reason: string): Promise<Bill>;
  closeWithoutProof(id: string, reason: string): Promise<Bill>;
  /** Image source for proof photos (adds the login header on the phone) */
  proofSource(url: string): { uri: string; headers?: Record<string, string> };

  importStatus(): Promise<ImportStatus>;
  drivers(): Promise<Person[]>;
  listUsers(): Promise<User[]>;
  createUser(u: NewStaff): Promise<User>;
  updateUser(id: string, patch: { name?: string; phone?: string | null; isActive?: boolean }): Promise<User>;
  resetPassword(id: string, tempPassword: string): Promise<User>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
