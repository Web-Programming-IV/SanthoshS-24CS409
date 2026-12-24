# EXP 8: Integrating MongoDB with React for Data Display

**Project:** FitLife AI  
**Course:** Web Programming IV  
**Verification status:** The source integration and automated API mapping are verified. Authenticated live MongoDB display and screenshots remain pending because the local services were unavailable during this run.

## Aim

Retrieve FitLife AI records from MongoDB through authenticated Express APIs and display them in React dashboard and tracker views.

## Technologies

React 19, TypeScript, Vite, Express 5, Mongoose, MongoDB Atlas, Firebase Authentication, Recharts, and browser local storage as a cache.

## Implementation

After Firebase sign-in, the frontend requests workouts, meals, water, steps, weight history, and sleep or mindfulness history from the Express API. Requests include a Firebase ID token. The backend verifies the token and uses the verified UID for MongoDB queries. The frontend merges server records with the account-scoped browser cache, retaining local-only records.

The dashboard displays nutrition totals, water intake, workout entries, and a step history chart. Activity Tracker charts manually logged steps. Progress Reports show workout, dated nutrition, and weight history when enough records exist. Heart rate and device-derived measurements are explicitly unavailable; no health metric API or device data is claimed.

## Relevant folders

```text
src/services/fitnessApi.ts              Authenticated data reads and mapping
src/App.tsx                             Data loading, cache merge, dashboard and charts
src/components/workouts/WorkoutDashboard.tsx
backend/src/routes/                     Existing tracker REST routes
backend/src/controllers/trackerController.ts
backend/src/services/trackerService.ts  UID-scoped MongoDB operations
EXP 8/Source Code/                      Curated source snapshots and path index
EXP 8/Output/                           Verification notes and pending screenshots
```

## Install and run

Use separate terminals from the project root:

```powershell
npm install
npm run dev
```

```powershell
cd backend
npm install
npm run dev
```

Configure the local frontend using `.env.example` copied by the developer to `.env.local`; configure backend values from `backend/.env.example` in a private `backend/.env`. Never copy real environment files into this experiment folder.

## Commands and evidence

```powershell
npm run build
npm run test:profile
npm run test:nutrition
node --experimental-strip-types src/services/fitnessApi.test.mjs
cd backend
npm test
```

`src/services/fitnessApi.test.mjs` uses mocked HTTP and a synthetic Firebase token. It verifies request paths, Bearer header mapping, response mapping, and cache merge behavior. This test does not establish that a signed-in browser loaded live MongoDB records.

## Output screenshots

No FitLife AI authenticated application screenshots were captured. Capture these after starting the app and signing in with an authorized test account: dashboard with real meal and workout data, Nutrition view with meal and water values, Activity Tracker with step history, and Progress Reports with dated weight or nutrition history. Keep tokens, account identifiers, and private health details out of screenshots.

## Result and limitations

The existing MongoDB-to-Express-to-React implementation and its automated request mapping are present. Live authenticated retrieval and visual rendering were not verified in this run. Health metrics have no frontend API, and account-scoped browser-only records are not automatically migrated to MongoDB.
