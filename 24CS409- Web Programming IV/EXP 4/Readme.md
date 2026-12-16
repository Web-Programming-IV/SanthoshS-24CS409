# Experiment 4 — JWT User Authentication

**Aim:** Demonstrate registration, password hashing, JWT issuance and protected routes in Express. This isolated lab uses JWT for clarity; the FitLife-AI backend itself currently uses Firebase token verification.

**Run:** `npm install`, copy `.env.example` to `.env`, set a long random `JWT_SECRET` and `MONGODB_URI`, then `npm start`. Send `POST /api/auth/register` with `{"name":"Asha","email":"asha@example.com","password":"StrongPass123"}` or `POST /api/auth/login` with email/password. Pass returned token as `Authorization: Bearer <token>` to `GET /api/profile`.
