"""
Bill Check BUSY sync agent.

Runs on the main shop PC next to BUSY 21. Reads delivery bills from BUSY's Access database
(read-only, a few seconds at a time) and sends them to the Bill Check API over HTTPS.

Commands
  python busy_agent.py explore                 list BUSY's tables and the columns that look useful
  python busy_agent.py explore --table Tran1   show the columns and the last few rows of one table
  python busy_agent.py find "PRS/7713"         search text columns for a value (slow on big tables)
  python busy_agent.py test                    run the mapping and print what would be sent (sends nothing)
  python busy_agent.py once                    one sync now
  python busy_agent.py sync                    keep syncing every few minutes (normal mode)

Settings come from config.ini (connection, API key) and mapping.ini (BUSY table/column names).
Only Python's standard library plus pyodbc is needed.
"""

from __future__ import annotations

import argparse
import configparser
import datetime as dt
import hashlib
import json
import logging
import os
import sys
import time
import urllib.error
import urllib.request
from decimal import Decimal
from logging.handlers import RotatingFileHandler
from typing import Any, Iterable

AGENT_VERSION = "0.1.0"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
HERE = os.path.dirname(os.path.abspath(__file__))
KEYWORDS = (
    "vch", "bill", "inv", "date", "time", "vehicle", "veh", "mobile", "phone", "party",
    "name", "address", "addr", "station", "salesman", "agent", "ship", "amount", "total",
    "qty", "item", "godown", "series", "code", "type",
)

log = logging.getLogger("busy-agent")


# ---------------------------------------------------------------- settings
class Settings:
    def __init__(self, config_path: str, mapping_path: str | None):
        cfg = configparser.ConfigParser(interpolation=None)
        if not cfg.read(config_path, encoding="utf-8"):
            raise SystemExit(f"Config file not found: {config_path} (copy config.example.ini)")
        self.api_url = cfg.get("api", "url", fallback="").rstrip("/")
        self.import_key = cfg.get("api", "import_key", fallback="")
        self.timeout = cfg.getint("api", "timeout_seconds", fallback=30)
        self.db_driver = cfg.get("busy", "driver", fallback="Microsoft Access Driver (*.mdb, *.accdb)")
        self.db_path = cfg.get("busy", "db_path", fallback="")
        self.db_password = cfg.get("busy", "password", fallback="")
        self.interval = max(1, cfg.getint("sync", "interval_minutes", fallback=3))
        self.lookback_days = max(1, cfg.getint("sync", "lookback_days", fallback=3))
        self.branches = [b.strip().upper() for b in cfg.get("sync", "branches", fallback="").split(",") if b.strip()]
        self.state_file = self._path(cfg.get("sync", "state_file", fallback="state.json"))
        self.log_file = self._path(cfg.get("sync", "log_file", fallback="agent.log"))
        self.batch_size = cfg.getint("sync", "batch_size", fallback=100)

        self.bills_query = ""
        self.items_query = ""
        self.branch_from_bill_no = True
        if mapping_path:
            m = configparser.ConfigParser(interpolation=None)
            if not m.read(mapping_path, encoding="utf-8"):
                raise SystemExit(f"Mapping file not found: {mapping_path} (copy mapping.example.ini)")
            self.bills_query = m.get("bills", "query", fallback="").strip()
            self.items_query = m.get("items", "query", fallback="").strip()
            self.branch_from_bill_no = m.getboolean("bills", "branch_from_bill_no", fallback=True)

    @staticmethod
    def _path(p: str) -> str:
        return p if os.path.isabs(p) else os.path.join(HERE, p)


# ---------------------------------------------------------------- database
class Db:
    """Thin wrapper so the same code runs on Access (pyodbc) and on SQLite in tests."""

    def __init__(self, s: Settings):
        self.kind = "sqlite" if s.db_driver.lower() == "sqlite" else "odbc"
        if self.kind == "sqlite":
            import sqlite3

            self.conn = sqlite3.connect(f"file:{s.db_path}?mode=ro", uri=True, detect_types=sqlite3.PARSE_DECLTYPES)
        else:
            try:
                import pyodbc  # type: ignore
            except ImportError:
                raise SystemExit("pyodbc is missing. Run: python -m pip install pyodbc")
            if not os.path.exists(s.db_path):
                raise SystemExit(f"BUSY data file not found: {s.db_path}")
            parts = [f"Driver={{{s.db_driver}}}", f"DBQ={s.db_path}", "ReadOnly=1", "Exclusive=0"]
            if s.db_password:
                parts.append(f"PWD={s.db_password}")
            try:
                self.conn = pyodbc.connect(";".join(parts) + ";", readonly=True, autocommit=True, timeout=30)
            except pyodbc.Error as e:  # pragma: no cover - only on Windows
                raise SystemExit(
                    "Could not open the BUSY database.\n"
                    f"  {e}\n"
                    "Check: the path, the password, that the 'Microsoft Access Driver' is installed, and that\n"
                    "Python and the driver are both 32-bit or both 64-bit (see README, 'Driver problems')."
                )

    def close(self):
        try:
            self.conn.close()
        except Exception:
            pass

    def query(self, sql: str, params: Iterable[Any] = ()) -> list[dict[str, Any]]:
        params = tuple(params)
        if self.kind == "sqlite":
            params = tuple(p.isoformat(" ") if isinstance(p, dt.datetime) else p for p in params)
        cur = self.conn.cursor()
        cur.execute(sql, params)
        cols = [c[0] for c in cur.description]
        rows = [dict(zip(cols, r)) for r in cur.fetchall()]
        cur.close()
        return rows

    def tables(self) -> list[str]:
        if self.kind == "sqlite":
            return [r["name"] for r in self.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        cur = self.conn.cursor()
        names = sorted(t.table_name for t in cur.tables(tableType="TABLE"))
        cur.close()
        return names

    def columns(self, table: str) -> list[tuple[str, str]]:
        if self.kind == "sqlite":
            return [(r["name"], r["type"]) for r in self.query(f'PRAGMA table_info("{table}")')]
        cur = self.conn.cursor()
        cols = [(c.column_name, c.type_name) for c in cur.columns(table=table)]
        cur.close()
        return cols

    def last_rows(self, table: str, n: int) -> list[dict[str, Any]]:
        if self.kind == "sqlite":
            return self.query(f'SELECT * FROM "{table}" ORDER BY rowid DESC LIMIT {int(n)}')
        return self.query(f"SELECT TOP {int(n)} * FROM [{table}]")


# ---------------------------------------------------------------- helpers
def to_iso_ist(date_val: Any, time_val: Any = None) -> str | None:
    """BUSY keeps local (IST) times without a zone. Accepts datetime, date, or text."""
    if date_val is None or date_val == "":
        return None
    if isinstance(date_val, str):
        txt = date_val.strip()
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%m-%Y %H:%M"):
            try:
                date_val = dt.datetime.strptime(txt, fmt)
                break
            except ValueError:
                continue
        else:
            raise ValueError(f"Unknown date format: {date_val!r}")
    if isinstance(date_val, dt.date) and not isinstance(date_val, dt.datetime):
        date_val = dt.datetime.combine(date_val, dt.time())
    d: dt.datetime = date_val
    if time_val not in (None, ""):
        t = parse_time(time_val)
        if t is not None:
            d = d.replace(hour=t.hour, minute=t.minute, second=t.second, microsecond=0)
    if d.tzinfo is None:
        d = d.replace(tzinfo=IST)
    return d.isoformat()


def parse_time(v: Any) -> dt.time | None:
    if isinstance(v, dt.datetime):
        return v.time()
    if isinstance(v, dt.time):
        return v
    txt = str(v).strip().upper()
    for fmt in ("%H:%M:%S", "%H:%M", "%I:%M %p", "%I:%M:%S %p", "%I:%M%p"):
        try:
            return dt.datetime.strptime(txt, fmt).time()
        except ValueError:
            continue
    return None


def text(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return s or None


def number(v: Any) -> float | None:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float, Decimal)):
        return float(v)
    try:
        return float(str(v).replace(",", ""))
    except ValueError:
        return None


def jsonable(v: Any) -> Any:
    if isinstance(v, (dt.date, dt.datetime, dt.time)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return float(v)
    if isinstance(v, (bytes, bytearray)):
        return f"<{len(v)} bytes>"
    return v


# ---------------------------------------------------------------- reading bills
def row_get(row: dict[str, Any], key: str) -> Any:
    """Column lookup that ignores case (Access returns aliases as written, SQLite too)."""
    if key in row:
        return row[key]
    low = key.lower()
    for k, v in row.items():
        if k.lower() == low:
            return v
    return None


def read_bills(db: Db, s: Settings, since: dt.date) -> list[dict[str, Any]]:
    if not s.bills_query:
        raise SystemExit("mapping.ini has no [bills] query yet. Run 'explore' first and fill it in.")
    since_dt = dt.datetime.combine(since, dt.time())
    rows = db.query(s.bills_query, [since_dt])
    bills: list[dict[str, Any]] = []
    for r in rows:
        bill_no = text(row_get(r, "bill_no"))
        if not bill_no:
            continue
        vehicle = text(row_get(r, "vehicle_no"))
        if not vehicle:
            continue  # counter sale
        branch = text(row_get(r, "branch"))
        if not branch and s.branch_from_bill_no:
            branch = bill_no.split("/")[0].strip() if "/" in bill_no else None
        branch = (branch or "").upper()
        if not branch:
            log.warning("Bill %s: cannot tell its branch, skipped", bill_no)
            continue
        if s.branches and branch not in s.branches:
            continue
        billed_at = to_iso_ist(row_get(r, "billed_at") or row_get(r, "billed_date"), row_get(r, "billed_time"))
        if not billed_at:
            log.warning("Bill %s: no date, skipped", bill_no)
            continue
        source_ref = text(row_get(r, "source_ref"))
        items: list[dict[str, Any]] = []
        if s.items_query and source_ref is not None:
            raw_ref = row_get(r, "source_ref")
            for it in db.query(s.items_query, [raw_ref]):
                name = text(row_get(it, "name"))
                qty = number(row_get(it, "qty"))
                if not name or qty is None:
                    continue
                items.append({
                    "name": name[:200],
                    "qty": qty,
                    "unit": text(row_get(it, "unit")),
                    "godown": text(row_get(it, "godown")),
                })
        address_parts = [text(row_get(r, k)) for k in ("address", "address2", "address3", "station")]
        address = ", ".join(p for p in address_parts if p) or None
        bills.append({
            "billNo": bill_no[:50],
            "branch": branch[:20],
            "billedAt": billed_at,
            "partyName": (text(row_get(r, "party_name")) or "Unknown")[:200],
            "partyPhone": text(row_get(r, "party_phone")),
            "address": address[:1000] if address else None,
            "salesman": text(row_get(r, "salesman")),
            "vehicleNo": vehicle[:30],
            "items": items,
            "grandTotal": number(row_get(r, "grand_total")),
            "sourceRef": source_ref,
        })
    return bills


# ---------------------------------------------------------------- state + sending
def bill_hash(b: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(b, sort_keys=True, default=str).encode()).hexdigest()[:20]


def load_state(path: str) -> dict[str, Any]:
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {"sent": {}}


def save_state(path: str, state: dict[str, Any]) -> None:
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f)
    os.replace(tmp, path)


def post_bills(s: Settings, bills: list[dict[str, Any]]) -> dict[str, Any]:
    body = json.dumps({"agentVersion": AGENT_VERSION, "bills": bills}).encode()
    req = urllib.request.Request(
        f"{s.api_url}/api/v1/import/bills",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json", "X-Import-Key": s.import_key, "User-Agent": f"bill-check-agent/{AGENT_VERSION}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=s.timeout) as resp:
            return json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:500]
        raise RuntimeError(f"API answered {e.code}: {detail}") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"Cannot reach the API: {e.reason}") from None


def sync_once(s: Settings, send: bool = True, today: dt.date | None = None) -> dict[str, Any]:
    today = today or dt.datetime.now(IST).date()
    since = today - dt.timedelta(days=s.lookback_days)
    db = Db(s)
    try:
        bills = read_bills(db, s, since)
    finally:
        db.close()  # never keep BUSY's file open between runs

    state = load_state(s.state_file)
    sent: dict[str, str] = state.get("sent", {})
    changed = [b for b in bills if sent.get(b["billNo"]) != bill_hash(b)]
    summary = {"found": len(bills), "toSend": len(changed), "created": 0, "updated": 0, "skipped": 0}
    if not send:
        summary["bills"] = changed
        return summary

    batches = [changed[i:i + s.batch_size] for i in range(0, len(changed), s.batch_size)] or [[]]
    for batch in batches:  # an empty batch is the heartbeat
        res = post_bills(s, batch)
        for k in ("created", "updated", "skipped"):
            summary[k] += int(res.get(k, 0))
        for b in batch:
            sent[b["billNo"]] = bill_hash(b)
        # Forget bills that left the look-back window so the state file stays small.
        keep = {b["billNo"] for b in bills}
        state["sent"] = {k: v for k, v in sent.items() if k in keep}
        state["lastSuccess"] = dt.datetime.now(IST).isoformat()
        save_state(s.state_file, state)
    return summary


# ---------------------------------------------------------------- explore
def explore(s: Settings, table: str | None, rows: int, out) -> None:
    db = Db(s)
    try:
        if table:
            cols = db.columns(table)
            print(f"Table {table}: {len(cols)} columns", file=out)
            for name, typ in cols:
                print(f"  {name:<32} {typ}", file=out)
            print(f"\nLast {rows} rows:", file=out)
            for r in db.last_rows(table, rows):
                print(json.dumps({k: jsonable(v) for k, v in r.items()}, ensure_ascii=False), file=out)
            return
        names = db.tables()
        print(f"{len(names)} tables in {s.db_path}\n", file=out)
        for t in names:
            try:
                cols = db.columns(t)
            except Exception as e:  # some system tables can't be read
                print(f"{t}: (cannot read columns: {e})", file=out)
                continue
            hits = [c for c, _ in cols if any(k in c.lower() for k in KEYWORDS)]
            print(f"{t} ({len(cols)} cols)" + (f"  likely useful: {', '.join(hits[:15])}" if hits else ""), file=out)
    finally:
        db.close()


def find(s: Settings, value: str, only_tables: list[str] | None, out) -> None:
    db = Db(s)
    text_types = ("char", "text", "memo", "varchar", "string")
    try:
        for t in only_tables or db.tables():
            try:
                cols = [c for c, typ in db.columns(t) if any(x in (typ or "").lower() for x in text_types)]
            except Exception:
                continue
            for c in cols:
                q = f'SELECT COUNT(*) AS n FROM "{t}" WHERE "{c}" LIKE ?' if db.kind == "sqlite" else f"SELECT COUNT(*) AS n FROM [{t}] WHERE [{c}] LIKE ?"
                try:
                    n = db.query(q, [f"%{value}%"])[0]["n"]
                except Exception:
                    continue
                if n:
                    print(f"found in {t}.{c}  ({n} rows)", file=out)
    finally:
        db.close()


# ---------------------------------------------------------------- main
def setup_logging(s: Settings, verbose: bool) -> None:
    log.setLevel(logging.DEBUG if verbose else logging.INFO)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    console = logging.StreamHandler(sys.stdout)
    console.setFormatter(fmt)
    log.addHandler(console)
    try:
        fh = RotatingFileHandler(s.log_file, maxBytes=2_000_000, backupCount=3, encoding="utf-8")
        fh.setFormatter(fmt)
        log.addHandler(fh)
    except OSError:
        pass


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Bill Check BUSY sync agent")
    p.add_argument("command", choices=["explore", "find", "test", "once", "sync"])
    p.add_argument("value", nargs="?", help="text to search for (find)")
    p.add_argument("--config", default=os.path.join(HERE, "config.ini"))
    p.add_argument("--mapping", default=os.path.join(HERE, "mapping.ini"))
    p.add_argument("--table", help="explore one table")
    p.add_argument("--tables", help="find: only these tables, comma-separated")
    p.add_argument("--rows", type=int, default=5)
    p.add_argument("--out", help="also write explore/find output to this file")
    p.add_argument("-v", "--verbose", action="store_true")
    a = p.parse_args(argv)

    needs_mapping = a.command in ("test", "once", "sync")
    s = Settings(a.config, a.mapping if needs_mapping else None)
    setup_logging(s, a.verbose)

    if a.command in ("explore", "find"):
        class Tee:
            def __init__(self, f):
                self.f = f

            def write(self, x):
                sys.stdout.write(x)
                if self.f:
                    self.f.write(x)

        f = open(a.out, "w", encoding="utf-8") if a.out else None
        try:
            if a.command == "explore":
                explore(s, a.table, a.rows, Tee(f))
            else:
                if not a.value:
                    raise SystemExit('Give a value to search for, e.g. find "PRS/7713"')
                find(s, a.value, [t.strip() for t in a.tables.split(",")] if a.tables else None, Tee(f))
        finally:
            if f:
                f.close()
        return 0

    if a.command == "test":
        res = sync_once(s, send=False)
        print(json.dumps(res, indent=2, ensure_ascii=False))
        print(f"\n{res['found']} delivery bills found, {res['toSend']} would be sent. Nothing was sent.")
        return 0

    if not s.api_url or not s.import_key:
        raise SystemExit("Set [api] url and import_key in config.ini")

    if a.command == "once":
        log.info("sync result: %s", sync_once(s))
        return 0

    log.info("Bill Check agent %s started, every %s min", AGENT_VERSION, s.interval)
    while True:
        started = time.monotonic()
        try:
            res = sync_once(s)
            log.info("found %(found)s, sent %(toSend)s (new %(created)s, updated %(updated)s)", res)
        except SystemExit as e:
            log.error("%s", e)
        except Exception as e:  # keep running; the API shows 'last import' if this repeats
            log.error("sync failed: %s", e)
        time.sleep(max(5.0, s.interval * 60 - (time.monotonic() - started)))


if __name__ == "__main__":
    sys.exit(main())
