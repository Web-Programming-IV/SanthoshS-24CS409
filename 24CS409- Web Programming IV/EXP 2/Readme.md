# Experiment 2 — REST API with Express.js and MongoDB

**Aim:** Implement CRUD endpoints for FitLife workout plans using Express and Mongoose.

**Run:** `npm install`, copy `.env.example` to `.env`, set `MONGODB_URI`, then `npm start`. API base: `http://localhost:5000/api/workouts`.

**Try:** `GET /api/workouts`; `POST /api/workouts` with JSON `{"title":"Morning Strength","goal":"Strength","difficulty":"Beginner","scheduledDate":"2026-12-20","duration":30}`; then use the returned `_id` with `GET`, `PUT` or `DELETE /api/workouts/:id`.
