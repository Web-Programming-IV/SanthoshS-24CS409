# Experiment 1 — Introduction to MERN Stack

**Aim:** Demonstrate how React, Express, Node.js and MongoDB fit together in the FitLife-AI project.

**Procedure:** Run the React client and Express API separately. The client requests `/api/health`; the API returns a JSON health status and its MongoDB connection state.

**Files:** `client/HealthPanel.jsx`, `server/server.js`, `server/package.json`, `server/.env.example`.

**Run:** In `server`, run `npm install`, copy `.env.example` to `.env`, then `npm start`. In a React/Vite client, copy `HealthPanel.jsx` into `src/` and render `<HealthPanel />`; configure Vite to proxy `/api` to `http://localhost:5000` (or set `VITE_API_URL`).

**Expected output:** A panel reports API status and database status. MongoDB may be disconnected until a local or Atlas URI is configured.
