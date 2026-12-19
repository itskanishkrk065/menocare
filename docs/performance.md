# Why the portal was slow after sign-in, and what changed

Measured on the development machine against the project's remote database (Neon, Singapore).
Single figures move by about 10% between runs and more at busy hours; take them as a guide.

## The cause

It was not the clinical engine: evaluating a patient takes about 50 ms. Four other things added up.

1. **Every question to the database is a round trip.** About 50 ms in a quiet hour, 100 to 200 ms
   at busy ones, and the first connection of all costs about two seconds. The code asked its
   questions one after the other, so a page that needed nine of them waited nine times.
2. **The same data was loaded again and again.** Five endpoints each loaded the patient's
   check-ins, bleeding, labs and medications for themselves, on every page load.
3. **Every borrowed connection was health-checked before use.** The pool's own check costs three
   round trips, about 140 ms, and every request paid it.
4. **Too much code and a duplicate load.** The portal downloaded the charting library (160 KB
   compressed) before showing anything, and it loaded all of a patient's data twice after sign-in
   (once with the default period, again with the saved one).

## What changed

### Backend

| Change | Where |
| --- | --- |
| A patient's check-ins, bleeding, labs and medications are fetched once and shared by the requests a page makes; dropped the moment that patient's data is written | `app/analytics/patient_bundle.py` (`load_longitudinal_records`, `invalidate_patient_records`) |
| Independent reads are asked together, each on its own connection, without opening a transaction | `app/core/database.py` (`gather_sessions`) |
| Connections are checked after 30 seconds without use instead of before every use; a keep-warm task checks them every 25 seconds while the app is in use and stops after ten idle minutes, so the database may sleep | `app/core/database.py` (`ensure_pool_fresh`, `keep_pool_warm`) |
| A larger pool (10 kept, 20 extra) and compressed responses | `app/core/database.py`, `app/main.py` |
| The triage queue reads the whole panel in a few queries instead of six per patient, and never waits for the engine in shadow mode | `app/services/prioritisation_service.py` |
| A check-in or a lab upload answers first; the engine's snapshot is refreshed afterwards | `app/api/v1/assessments.py`, `labs.py`, `app/services/clinical_state_service.py` |
| The signed-in user and their profile are read in one query | `app/api/deps.py` |

### Website

| Change | Where |
| --- | --- |
| Identical requests in flight are merged, so two panels needing the same data make one request | `src/api/client.ts` |
| The reporting period is remembered on the device, so the first load after sign-in asks for the right one | `src/pages/PatientDashboard.tsx` |
| Charts, the desktop grid, the dashboard widgets and a patient's record load when they are first shown | `src/components/shared/charts/lazy.tsx`, `src/doctor-dashboard/lazy.tsx` |
| The phone screens load only on a phone | `src/mobile/lazyPatient.tsx`, `src/mobile/doctor/lazyDoctor.tsx` |
| The development server prepares the portal code as soon as it starts | `vite.config.ts` |

## What it achieved

| Request | Before | After |
| --- | --- | --- |
| Doctor's triage queue (9 patients) | 9.5 s | 0.7 s |
| Patient overview | 2.2 s | 0.5 s |
| Screening (differential) | 2.0 s | 0.2 s |
| Doctor's patient list | 1.7 s | 0.9 s |
| Doctor's message threads | 1.1 s | 0.5 s |
| Check-in history | 1.8 s | 0.9 s |

Code downloaded to open a portal (compressed): patient about 460 KB before, about 270 KB on a
phone and about 235 KB on a desktop now; doctor about 475 KB before, about 215 KB on a phone.

The queue returns the same tiers, scores and reasons as before the change, checked against a
saved copy of its output.

## Things to know

- **The first request after a quiet half-minute checks the idle connections first** (one round
  trip). Requests during normal activity pay nothing. A connection that dies while in use costs
  the one request that finds it; the next request checks all the others.
- **A connection that has been idle longer than the database's sleep delay** still costs a
  reconnection, about two seconds. That is the database waking up, not the application.
- **On serverless hosting** (Vercel) the keep-warm task does not run; each function instance
  holds its own small pool, and the idle check still applies.
- **The queue is fastest when its snapshots already exist.** In shadow mode the first load of a
  day returns at once and fills them in the background; the engine comparison appears on the next
  load. In `on` mode the queue waits for them, because there the engine decides.

## Re-measuring

From the repository root, with the backend running on port 8000:

```
.venv/bin/python <path>/count.py      # statements, database time and total time per endpoint
```

or simply time a request:

```
curl -s -o /dev/null -w "%{time_total}\n" -H "Authorization: Bearer <token>" \
  "http://127.0.0.1:8000/api/v1/triage/queue"
```

In the browser, the Network panel with "Disable cache" off shows the same picture: look for the
last request of the first wave to finish.
