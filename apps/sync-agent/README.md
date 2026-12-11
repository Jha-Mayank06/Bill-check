# BUSY sync agent: setup guide for the shop PC

The agent runs on the **main PC at the main branch**, where BUSY 21 keeps every branch's data.
Every few minutes it opens BUSY's data file **read-only** for a few seconds, picks out the main
shop's sales bills that have a **Vehicle No.**, and sends them to the Bill Check API. It only sends
out over HTTPS, so no ports need opening at the shop. Nothing in BUSY is ever changed.

Plan about **1–2 hours** at the shop. Bring: a pen drive with this folder, the API address and import
key (from Coolify), and ask the shop for the BUSY database password.

## 1. Install (once)

1. **Python 3.12+** from python.org. Tick "Add python.exe to PATH".
   - **Pick the same bitness as the Access driver** (step 2). If unsure, start with 64-bit; if
     step 4 says "Data source name not found", use 32-bit Python instead.
2. **Access driver:** open *ODBC Data Sources (64-bit)* and *(32-bit)* from the Start menu, *Drivers*
   tab. If "Microsoft Access Driver (\*.mdb, \*.accdb)" is in neither, install the
   *Microsoft Access Database Engine 2016 Redistributable* from Microsoft's site, same bitness as Python.
3. Copy this `sync-agent` folder to `C:\BillCheck\sync-agent`, open Command Prompt there and run:
   ```
   python -m pip install -r requirements.txt
   copy config.example.ini config.ini
   copy mapping.example.ini mapping.ini
   ```
4. Edit `config.ini`:
   - `[busy] db_path`: the full path of this year's data file, e.g. `...\db12026.bds`
     (in BUSY: *Company → Open* shows the data folder)
   - `[busy] password`: the BUSY database password, if any
   - `[api] url` and `import_key`
   - `[sync] branches`: the main shop's invoice series (`PRS` unless explore shows otherwise)

## 2. Explore: find where BUSY keeps each field

Make a test delivery bill in BUSY first if there isn't a recent one, and note its bill no.,
vehicle no. and party mobile.

```
python busy_agent.py explore --out explore-report.txt
python busy_agent.py find "PRS/7713" --out find-billno.txt
python busy_agent.py find "BR01GF7839" --out find-vehicle.txt
python busy_agent.py find "9876543210" --out find-mobile.txt
python busy_agent.py explore --table Tran1 --rows 3
```

- `explore` lists all tables and flags columns with useful-looking names (vehicle, mobile, date…).
- `find` shows which table and column hold a value. It reads whole tables, so it can take a few
  minutes on the big file; use `--tables Tran1,VchOtherInfo` to limit it.

## 3. Fill in mapping.ini

`mapping.ini` holds two SQL queries: one row per sales bill, and the item lines of one bill.
The example is a **first guess** at BUSY's usual layout (Tran1, Tran2, Master1, VchOtherInfo,
MasterAddressInfo). Change table and column names to what explore/find showed. Keep the `AS ...`
names exactly as they are: the agent looks for those.

If you're stuck, send `explore-report.txt` (table and column names only) in the Bill Check thread
and Claude will write the mapping. **Don't send `--table` output or `config.ini`**: they contain
customer data and passwords.

Check the result without sending anything:

```
python busy_agent.py test
```

It prints the bills it would send. Check a few against BUSY: bill no., date and time, party,
mobile, vehicle no. and items. Counter sales (no vehicle no.) and other branches must not appear.

## 4. Go live

```
python busy_agent.py once
```

The bills should now show in the Bill Check app, and Admin should see a recent "last import" time.

Then make it start with Windows:
1. Open *Task Scheduler* → *Create Task*.
2. *General*: name "Bill Check agent", tick "Run whether user is logged on or not".
3. *Triggers*: "At startup".
4. *Actions*: start `C:\BillCheck\sync-agent\run-agent.bat`.
5. *Settings*: tick "If the task fails, restart every 1 minute", untick "Stop the task if it runs longer than".
6. Right-click the task → *Run*. Check `agent.log` after 5 minutes.

## Day-to-day

- `agent.log` shows every run. If the main PC is off or the internet is down, the app shows the
  last import time going stale; the agent catches up on its own once things are back.
- It re-reads the last `lookback_days` (default 3) of bills each run and only sends new or changed ones.
- **New financial year** (April): BUSY starts a new data file (e.g. `db12027.bds`). Update
  `db_path` in `config.ini` and restart the task.
- A BUSY update may rename columns. If bills stop coming, run `python busy_agent.py test` to see the
  error, and fix `mapping.ini`.

## Driver problems

| Message | Fix |
|---|---|
| `Data source name not found and no default driver specified` | Python and the Access driver are different bitness. Install the other Python (32/64-bit) or the other driver. |
| `Not a valid password` | Set `[busy] password`. |
| `Unrecognized database format` or it refuses the `.bds` name | Make a link with an `.mdb` name, in an admin Command Prompt: `mklink C:\BillCheck\busy.mdb "<full path>\db12026.bds"`, and point `db_path` at `C:\BillCheck\busy.mdb`. |
| `Could not use ''; file already in use` | BUSY has it open exclusively. Check `ReadOnly`/`Exclusive` aren't overridden; try again when BUSY is on its main screen. |

## For developers

Tests use a SQLite file shaped like BUSY's tables and a fake API:

```
python -m unittest discover -s tests
```
