# Bill Check API (v1)

Base path `/api/v1`. JSON everywhere except the delivery upload (multipart).
Errors: `{ "error": { "code": "BILL_INVALID_STATUS", "message": "..." } }`.
All routes except `/auth/login`, `/auth/refresh`, `/auth/logout`, `/import/bills` and `/health`
need `Authorization: Bearer <accessToken>`.

## Status flow

```
BUSY import          cashier/admin        driver          driver          driver + photo + signature
  CREATED ──assign──► ASSIGNED ──loaded──► LOADED ──left──► LEFT ──deliver──► DELIVERED
     └──────────── cancel (cashier: before LOADED, admin: until LEFT) ──────────► CANCELLED
Admin "close without proof" (with reason): ASSIGNED/LOADED/LEFT → DELIVERED
Reassign from LOADED returns the bill to ASSIGNED. No reassign after LEFT.
```

- Delivered and cancelled bills are locked (409).
- Repeating a driver step that already happened returns the bill (safe retries on weak network).
- `totalMinutes` = delivered − billed in BUSY; `travelMinutes` = delivered − left.

## Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{ empId, password }` → `{ accessToken, refreshToken, user }`. 5 wrong tries lock for 15 min (423). |
| POST | `/auth/refresh` | `{ refreshToken }` → new pair; old token stops working |
| POST | `/auth/logout` | `{ refreshToken }` |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` (8+ chars, letter + number) |
| GET | `/auth/me` | current user |

Users with a temporary password get 403 on everything except `/auth/*` until they change it.

## Users (Admin)
| Method | Path | Notes |
|---|---|---|
| GET | `/users?role=&active=&q=` | |
| POST | `/users` | `{ name, phone?, role, empId, tempPassword }` |
| GET/PATCH | `/users/:id` | PATCH `{ name?, phone?, isActive? }`; deactivating ends their sessions |
| POST | `/users/:id/reset-password` | `{ tempPassword }` |
| GET | `/drivers` | Admin + Cashier: active drivers for the picker |

## Bills
| Method | Path | Who |
|---|---|---|
| GET | `/bills?status=&active=true&from=&to=&driverId=&branch=&q=&page=&limit=` | Admin, Cashier: all. Driver: own lots |
| GET | `/bills/:id` | scoped |
| GET | `/bills/:id/events` | scoped; audit timeline (`actor: null` = BUSY import) |
| POST | `/bills/:id/assign` | Admin, Cashier: `{ driverId }` or `{ hiredDriver: { name, phone } }`, plus optional `vehicleNo`, `vehicleHired` (vehicle for this trip; default is BUSY's Vehicle No.) |
| POST | `/bills/:id/loaded` | assigned Driver; Admin/Cashier only for a hired driver |
| POST | `/bills/:id/left` | assigned Driver; Admin/Cashier only for a hired driver |
| POST | `/bills/:id/deliver` | assigned Driver (Admin/Cashier for a hired driver); multipart: `photo`, `signature` (JPEG/PNG), `receivedByName?` |
| POST | `/bills/:id/delivery-link` | Admin, Cashier, hired-driver bills only: `{ url, expiresAt }`, a new 48-hour link (the old one stops working) |
| GET | `/bills/:id/proof/photo`, `/bills/:id/proof/signature` | scoped |
| POST | `/bills/:id/cancel` | Admin, Cashier: `{ reason }` |
| POST | `/bills/:id/close-without-proof` | Admin: `{ reason }` |

## Hired / outside drivers
A bill can go with a driver from outside who has no account (`hiredDriver` on assign, `driver: null`).
The counter marks Loaded / Left for them, or sends the delivery link on WhatsApp. The link opens a
page served by this API at `/d/<token>` (no login) that calls:

| Method | Path | Notes |
|---|---|---|
| GET | `/public/delivery/:token` | bill for the driver: party, phone, address, items, vehicle, status. No amounts |
| POST | `/public/delivery/:token/left` | from ASSIGNED or LOADED (loading is recorded at the same moment) |
| POST | `/public/delivery/:token/deliver` | from LEFT; multipart like `/bills/:id/deliver` |

Only the sha256 of the token is stored. A new assignment, cancel or close ends the link; it also
expires after 48 hours. Tokens are removed from request logs. Events made through the link have
`actor: null` and `meta.via = "link"`.

## WhatsApp bot
- **Events out:** on LEFT and DELIVERED (also closed without proof) the API POSTs to `NOTIFY_WEBHOOK_URL`
  with headers `X-BillCheck-Event` (`bill.left` / `bill.delivered`) and
  `X-BillCheck-Signature: sha256=<HMAC-SHA256(raw body, NOTIFY_SECRET)>`. Body:
  `{ event, eventId, sentAt, bill: { billNo, uniqueCode, partyName, partyPhone, address, vehicleNo,
  driverName, driverPhone, items, leftAt, deliveredAt, receivedByName, proofPhotoUrl } }`. No amounts.
  `proofPhotoUrl` is a signed public address (7 days). Up to 3 tries on network errors and 5xx; never
  blocks the driver.
- **Status lookup:** `GET /integrations/bills?phone=<mobile>` with `X-Bot-Key: <BOT_API_KEY>`: that
  phone's bills from the last 7 days (not cancelled), newest first, no amounts.

## BUSY import (sync agent)
`POST /import/bills` with header `X-Import-Key: <IMPORT_API_KEY>`:

```json
{
  "agentVersion": "0.1.0",
  "bills": [{
    "billNo": "PRS/7713/2026-27", "branch": "PRS", "billedAt": "2026-12-11T10:15:00+05:30",
    "partyName": "Ravi Kumar", "partyPhone": "9876543210", "address": "Main Road, Parsa",
    "salesman": "Amit", "vehicleNo": "BR01GF7839",
    "items": [{ "name": "Kajaria Tile 600x600", "qty": 20, "unit": "BOX", "godown": "PARSA" }],
    "grandTotal": 45210.5, "sourceRef": "12345"
  }]
}
```

- Same `billNo` again is safe: it updates the bill only while it is CREATED or ASSIGNED.
- Bills without a vehicle no., or from a series not in `IMPORT_BRANCHES`, are skipped.
- An empty `bills` list is a heartbeat. `GET /import/status` (Admin, Cashier) shows the last import time and `stale: true` after `IMPORT_STALE_MINUTES`.
