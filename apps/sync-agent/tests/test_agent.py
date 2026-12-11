"""Tests for the sync agent, using a SQLite file shaped like BUSY's tables and a fake API."""

import datetime as dt
import io
import json
import os
import sqlite3
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import busy_agent  # noqa: E402

AGENT_DIR = os.path.join(os.path.dirname(__file__), "..")
TODAY = dt.date(2026, 12, 11)


def make_busy_db(path):
    c = sqlite3.connect(path)
    c.executescript(
        """
        CREATE TABLE Master1 (Code INTEGER, Name TEXT, MasterType INTEGER);
        CREATE TABLE MasterAddressInfo (MasterCode INTEGER, Address1 TEXT, Address2 TEXT, Station TEXT, Mobile TEXT);
        CREATE TABLE Tran1 (VchCode INTEGER, VchType INTEGER, [Date] TEXT, VchNo TEXT, MasterCode1 INTEGER, VchAmtBaseCur REAL);
        CREATE TABLE VchOtherInfo (VchCode INTEGER, VchTime TEXT, SalesmanName TEXT, VehicleNo TEXT);
        CREATE TABLE Tran2 (VchCode INTEGER, RecType INTEGER, MasterCode1 INTEGER, MasterCode2 INTEGER, CM1 INTEGER, Value1 REAL);
        INSERT INTO Master1 VALUES (1,'Ravi Kumar',2),(2,'Cash',2),(10,'Kajaria Tile 600x600',6),(20,'BOX',8),(30,'PARSA',11);
        INSERT INTO MasterAddressInfo VALUES (1,'Main Road','Ward 4','Parsa','9876543210');
        -- delivery bill, main shop
        INSERT INTO Tran1 VALUES (101,9,'2026-12-11 00:00:00','PRS/7713/2026-27',1,45210.5);
        INSERT INTO VchOtherInfo VALUES (101,'02:19 PM','Amit','BR01GF7839');
        INSERT INTO Tran2 VALUES (101,2,10,30,20,-24);
        -- counter sale (no vehicle)
        INSERT INTO Tran1 VALUES (102,9,'2026-12-11 00:00:00','PRS/7714/2026-27',2,500);
        INSERT INTO VchOtherInfo VALUES (102,'02:30 PM','Amit','');
        -- other branch
        INSERT INTO Tran1 VALUES (103,9,'2026-12-11 00:00:00','MZP/55/2026-27',1,900);
        INSERT INTO VchOtherInfo VALUES (103,'03:00 PM','Raj','BR02AB1234');
        -- purchase voucher, not a sale
        INSERT INTO Tran1 VALUES (104,2,'2026-12-11 00:00:00','PRS/P/1',1,100);
        INSERT INTO VchOtherInfo VALUES (104,'03:00 PM','','BR01XX0001');
        -- too old for the look-back window
        INSERT INTO Tran1 VALUES (105,9,'2026-11-01 00:00:00','PRS/6000/2026-27',1,100);
        INSERT INTO VchOtherInfo VALUES (105,'10:00 AM','Amit','BR01GF7839');
        """
    )
    c.commit()
    c.close()


class FakeApi:
    def __init__(self, status=200):
        self.calls = []
        self.status = status
        api = self

        class H(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                api.calls.append({"path": self.path, "key": self.headers.get("X-Import-Key"), "body": body})
                self.send_response(api.status)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                n = len(body["bills"])
                self.wfile.write(json.dumps({"received": n, "created": n, "updated": 0, "skipped": 0}).encode())

            def log_message(self, *a):
                pass

        self.server = HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def close(self):
        self.server.shutdown()


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.db = os.path.join(self.tmp, "busy.db")
        make_busy_db(self.db)
        self.api = FakeApi()
        self.cfg = os.path.join(self.tmp, "config.ini")
        with open(self.cfg, "w") as f:
            f.write(
                f"[api]\nurl = {self.api.url}\nimport_key = secret-key\n"
                f"[busy]\ndriver = sqlite\ndb_path = {self.db}\n"
                f"[sync]\nbranches = PRS\nlookback_days = 3\n"
                f"state_file = {os.path.join(self.tmp, 'state.json')}\nlog_file = {os.path.join(self.tmp, 'agent.log')}\n"
            )
        self.settings = busy_agent.Settings(self.cfg, os.path.join(AGENT_DIR, "mapping.example.ini"))

    def tearDown(self):
        self.api.close()

    def test_reads_only_main_shop_delivery_sales(self):
        res = busy_agent.sync_once(self.settings, send=False, today=TODAY)
        self.assertEqual(res["found"], 1)
        b = res["bills"][0]
        self.assertEqual(b["billNo"], "PRS/7713/2026-27")
        self.assertEqual(b["branch"], "PRS")
        self.assertEqual(b["billedAt"], "2026-12-11T14:19:00+05:30")
        self.assertEqual(b["partyName"], "Ravi Kumar")
        self.assertEqual(b["partyPhone"], "9876543210")
        self.assertEqual(b["address"], "Main Road, Ward 4, Parsa")
        self.assertEqual(b["vehicleNo"], "BR01GF7839")
        self.assertEqual(b["salesman"], "Amit")
        self.assertEqual(b["grandTotal"], 45210.5)
        self.assertEqual(b["items"], [{"name": "Kajaria Tile 600x600", "qty": 24.0, "unit": "BOX", "godown": "PARSA"}])
        self.assertEqual(self.api.calls, [])  # test mode sends nothing

    def test_sends_once_then_only_heartbeats_until_something_changes(self):
        busy_agent.sync_once(self.settings, today=TODAY)
        self.assertEqual(len(self.api.calls), 1)
        self.assertEqual(self.api.calls[0]["key"], "secret-key")
        self.assertEqual(self.api.calls[0]["path"], "/api/v1/import/bills")
        self.assertEqual(len(self.api.calls[0]["body"]["bills"]), 1)

        busy_agent.sync_once(self.settings, today=TODAY)
        self.assertEqual(self.api.calls[1]["body"]["bills"], [])  # heartbeat

        c = sqlite3.connect(self.db)
        c.execute("UPDATE MasterAddressInfo SET Mobile = '9123456780'")
        c.commit()
        c.close()
        busy_agent.sync_once(self.settings, today=TODAY)
        self.assertEqual(self.api.calls[2]["body"]["bills"][0]["partyPhone"], "9123456780")

    def test_all_branches_when_none_set(self):
        self.settings.branches = []
        res = busy_agent.sync_once(self.settings, send=False, today=TODAY)
        self.assertEqual(sorted(b["billNo"] for b in res["bills"]), ["MZP/55/2026-27", "PRS/7713/2026-27"])

    def test_failed_send_is_retried_next_time(self):
        self.api.status = 500
        with self.assertRaises(RuntimeError):
            busy_agent.sync_once(self.settings, today=TODAY)
        self.api.status = 200
        busy_agent.sync_once(self.settings, today=TODAY)
        self.assertEqual(len(self.api.calls[-1]["body"]["bills"]), 1)

    def test_explore_lists_tables_and_hints(self):
        out = io.StringIO()
        busy_agent.explore(self.settings, None, 5, out)
        text = out.getvalue()
        self.assertIn("Tran1", text)
        self.assertIn("VehicleNo", text)
        out = io.StringIO()
        busy_agent.explore(self.settings, "VchOtherInfo", 2, out)
        self.assertIn("BR01GF7839", out.getvalue())

    def test_find_locates_a_value(self):
        out = io.StringIO()
        busy_agent.find(self.settings, "BR01GF7839", None, out)
        self.assertIn("VchOtherInfo.VehicleNo", out.getvalue())

    def test_time_parsing(self):
        self.assertEqual(busy_agent.to_iso_ist("2026-12-11", "14:05"), "2026-12-11T14:05:00+05:30")
        self.assertEqual(busy_agent.to_iso_ist(dt.datetime(2026, 12, 11, 9, 30)), "2026-12-11T09:30:00+05:30")
        self.assertEqual(busy_agent.to_iso_ist("11/12/2026", "2:19 PM"), "2026-12-11T14:19:00+05:30")


if __name__ == "__main__":
    unittest.main()
