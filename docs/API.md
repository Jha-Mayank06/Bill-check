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
| POST | `/bills/:id/assign` | Admin, Cashier: `{ driverId }` |
| POST | `/bills/:id/loaded` | assigned Driver |
| POST | `/bills/:id/left` | assigned Driver |
| POST | `/bills/:id/deliver` | assigned Driver; multipart: `photo`, `signature` (JPEG/PNG), `receivedByName?` |
| GET | `/bills/:id/proof/photo`, `/bills/:id/proof/signature` | scoped |
| POST | `/bills/:id/cancel` | Admin, Cashier: `{ reason }` |
| POST | `/bills/:id/close-without-proof` | Admin: `{ reason }` |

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
