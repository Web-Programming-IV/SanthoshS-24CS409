# EXP 9: Advanced Data Operations with MongoDB

**Project:** FitLife AI  
**Course:** Web Programming IV  
**Verification status:** Aggregation pipelines, route isolation, date validation, and schema-index checks pass automated tests. Live MongoDB aggregation and execution-statistics verification remain pending: the configured Atlas hostname could not be resolved from this environment.

## Aim

Use MongoDB aggregation operations to summarize existing nutrition, workout, and activity records while maintaining authenticated-user isolation.

## Technologies

Node.js, Express 5, TypeScript, Mongoose, MongoDB aggregation pipelines, Firebase ID-token verification, and Node.js test runner.

## Algorithm

1. Verify the Firebase ID token in the route middleware and take the UID only from the verified request identity.
2. Validate optional `from` and `to` date strings as an ordered, inclusive `YYYY-MM-DD` pair.
3. Match documents on the verified `firebaseUid` and stored `localDate`.
4. Group by `localDate`; calculate nutrition totals and averages, workout counts and minutes, or activity steps and totals.
5. Sort summary rows by date and return only aggregate values.
6. Use the explicit Mongo verification command with a unique synthetic UID to check real server results and `executionStats`, when Atlas connectivity is available.

## Aggregation endpoints

All routes require a Firebase Bearer token:

- `GET /api/analytics/nutrition?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/analytics/workouts?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/analytics/activity?from=YYYY-MM-DD&to=YYYY-MM-DD`

The date pair is optional, but if supplied both values are required. Date grouping uses the record's saved `localDate`, so a UTC timestamp near midnight does not move the user's recorded day. Legacy documents without `localDate` are excluded from these grouped summaries.

## Indexes and query performance

Existing compound indexes cover `{ firebaseUid: 1, localDate: -1 }` for nutrition and activity. The Workout schema declares the same index for its analytics date filter. The automated suite verifies declared schema indexes. It does not prove those indexes exist in Atlas.

To inspect a real plan without printing documents or UID, build the backend and run in PowerShell with authorized synthetic test values:

```powershell
cd backend
npm run build
$env:ANALYTICS_EXPLAIN_KIND = 'nutrition'
$env:ANALYTICS_EXPLAIN_UID = '<authorized synthetic test UID>'
$env:ANALYTICS_EXPLAIN_FROM = '2026-05-01'
$env:ANALYTICS_EXPLAIN_TO = '2026-05-07'
npm run analytics:explain
```

The command reports plan stage names and counts/timing only. It requires a database connection. The integration verification script creates rows only after confirming two random synthetic UIDs have no existing records; its connection disables Mongoose auto-index creation and its cleanup is restricted to those synthetic UIDs:

```powershell
npm run analytics:verify-mongo
```

## Install, run, and test

```powershell
cd backend
npm install
npm run dev
npm test
```

`npm test` includes unit and route tests for all three pipeline shapes, verified UID usage on every analytics route, ignored caller-supplied UID, inclusive date filtering, invalid date rejection, and timezone-preserving local-date behavior.

## Source and output

Curated source snapshots and original paths are in `Source Code/SOURCE_INDEX.txt`. No MongoDB user records are included. The actual synthetic-dataset and explain result is pending Atlas DNS/network access; see `Output/PENDING_EVIDENCE.md`.

## Result and limitations

The endpoints and automated safety checks are implemented. Live aggregation output, live index inventory, and execution statistics were not obtained because DNS resolution for the configured Atlas host failed with `ECONNREFUSED`. No MongoDB documents were written or changed in this run.
