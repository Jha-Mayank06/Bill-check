/**
 * Sends a few fake BUSY bills to the API, the same way the sync agent will.
 * Usage: API_URL=http://localhost:4000 IMPORT_API_KEY=... npm run demo:import -w @bill-check/api
 */
const API_URL = process.env.API_URL || 'http://localhost:4000';
const KEY = process.env.IMPORT_API_KEY;
if (!KEY) throw new Error('Set IMPORT_API_KEY');

const n = Math.floor(Date.now() / 1000) % 100000;
const now = new Date().toISOString();
const bills = [
  { party: 'Ravi Kumar', phone: '9876543210', item: 'Kajaria Tile 600x600 Glossy', qty: 24, unit: 'BOX' },
  { party: 'Sunita Devi', phone: '9123456780', item: 'Makrana White Marble', qty: 180, unit: 'SQFT' },
  { party: 'Counter Sale', phone: null, item: 'Tile Adhesive 20kg', qty: 5, unit: 'BAG', noVehicle: true },
].map((b, i) => ({
  billNo: `PRS/${n + i}/2026-27`,
  branch: 'PRS',
  billedAt: now,
  partyName: b.party,
  partyPhone: b.phone,
  address: 'Parsa Bazar',
  salesman: 'Demo',
  vehicleNo: b.noVehicle ? '' : 'BR01GF7839',
  items: [{ name: b.item, qty: b.qty, unit: b.unit, godown: 'PARSA' }],
  grandTotal: 1000 * (i + 1),
}));

fetch(`${API_URL}/api/v1/import/bills`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Import-Key': KEY },
  body: JSON.stringify({ agentVersion: 'demo', bills }),
})
  .then(async (r) => console.log(r.status, await r.text()))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
