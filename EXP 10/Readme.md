# EXP 10: Production Builds and Cloud Deployment Readiness

**Project:** FitLife AI
**Course:** Web Programming IV
**Deployment status:** Production build readiness is verified locally. Cloud deployment and public URL verification are pending.

## Aim

Prepare the existing FitLife AI frontend and backend for cloud hosting with production builds, environment-driven URLs, CORS, server-side secrets, and MongoDB Atlas connectivity.

## Technologies

React, TypeScript, Vite, Node.js, Express, Firebase Authentication, Socket.IO, MongoDB Atlas, Vercel static hosting, and Render web services.

## Existing configuration

- Frontend reads `VITE_FITLIFE_API_BASE_URL` at build time. Set it to the Render API URL ending in `/api`.
- Backend reads `PORT` and `CLIENT_URL`; `CLIENT_URL` accepts a comma-separated origin list used by Express CORS and Socket.IO.
- Backend-only values such as `MONGODB_URI` and Firebase Admin credentials belong in Render's secret environment settings. Values prefixed `VITE_` are public browser bundle configuration and must not contain secrets.
- Atlas must allow the backend host's required outbound network path and use a database user limited to the FitLife database. Keep TLS enabled in the Atlas connection string. Do not use a broad `0.0.0.0/0` allowlist for production.

## Local production build verification

From the project root, verify each build independently:

```powershell
npm ci
npm run build
```

```powershell
cd backend
npm ci
npm run build
```

The Vite build writes `dist/`; the backend TypeScript build writes `backend/dist/`. These generated directories are local build output and are not copied into the experiment source folder.

## Vercel frontend configuration

1. Import the repository into Vercel and set the project root to the repository root.
2. Use `npm ci` as the install command, `npm run build` as the build command, and `dist` as the output directory.
3. Set `VITE_FITLIFE_API_BASE_URL` to `https://<render-service>.onrender.com/api` and configure the existing Firebase Web SDK `VITE_FIREBASE_*` values as needed.
4. Set the Vercel production origin in Render's `CLIENT_URL`. Add only trusted frontend origins.
5. The root `vercel.json` rewrites SPA paths to `index.html` so client-side routes can load directly.

## Render backend configuration

1. Create a Node web service for this repository with the service root directory set to `backend`.
2. Use `npm ci` for install, `npm run build` for build, and `npm start` for start.
3. Set `PORT` through the Render runtime. Set `CLIENT_URL` to the deployed Vercel origin.
4. Add `MONGODB_URI`, `FIREBASE_SERVICE_ACCOUNT_JSON` or the supported separate Firebase Admin variables through Render's private environment settings. Do not commit these values.
5. Configure `/api/health` as the health-check path. Confirm its response reports the expected database connection before describing the backend as connected.

## MongoDB Atlas connectivity

Create or select a production database user with minimum required permissions, add only the cloud provider's documented egress addresses or an appropriate private network path to Atlas, and use the Atlas TLS-enabled connection string in Render. The provider's outbound address behavior can vary by service plan; verify it in the provider dashboard before setting Atlas access rules.

## Output and result

Local production build results are recorded in `Output/build-verification.txt`. No public deployment URL has been created or verified. Cloud deployment remains pending. The canonical PDF matches the corrected deployment-readiness title and DOCX content.
