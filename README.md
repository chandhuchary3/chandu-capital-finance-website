# Chandu Capital Finance — Website

Premium dark navy + gold business website for **Chandu Capital Finance**
(Hayathnagar & Hyderabad–Rangareddy). Fully responsive: iPhone, iPad,
laptops, computers and Android mobiles.

## Features
- Home, Services, Enquiry, Profile pages (bottom nav on mobile, top nav on desktop)
- Daily Finance (from ₹5,000), Weekly Finance (₹10,000–₹20,000),
  Monthly Finance (up to ₹1,00,000), Bike EMI (up to 60 months)
- Gold Loan & Silver Loan pages with **live gold/silver rates** (auto-refresh
  every 5 minutes, graceful fallback to last known rates) and loan-amount
  estimate calculators
- Floating **AI Chat** (answers services/rates/areas/apply questions) and
  **Call** buttons at bottom-right
- Login / Register / Profile / Enquiry backed by a Python API + SQLite;
  the frontend also works standalone (on-device fallback) if the backend
  is unreachable, so the site never breaks

## Tech
- Frontend: HTML, CSS, JavaScript (`frontend/`)
- Backend: Python + FastAPI + SQLite (`backend/main.py`)

## Run locally (full stack)
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
# open http://localhost:8000
```
The backend serves the frontend and the `/api/*` endpoints together.

Frontend only (static): open `frontend/index.html` or serve the folder with
any static host (e.g. Cloudflare Pages — publish directory: `frontend`).

## Configuration
Edit `frontend/config.js`:
- `phone` — business phone/WhatsApp number, currently `919703183283`
  (Call = tel:+919703183283, WhatsApp = https://wa.me/919703183283).
- Email shown on site: chandrashekarrudra11@gmail.com · Timings: 10:00 AM–6:00 PM, Sunday holiday.
- `apiBase` — Python backend URL when hosted separately from the frontend
  (leave `""` for same-origin).

Backend environment variables: `CCF_SECRET` (token signing secret — set a
long random value in production), `CCF_DB` (SQLite path), `CCF_CORS`
(allowed origins, comma-separated).

## Deploy
- **Frontend:** Cloudflare Pages project `chanducapitalfinance`,
  publish directory `frontend` (no build command). Live link:
  `https://chanducapitalfinance.pages.dev`
- **Backend:** any Python host (e.g. Render/Railway/a VPS):
  start command `uvicorn main:app --host 0.0.0.0 --port $PORT` from `backend/`,
  then set `apiBase` in `frontend/config.js` to that URL and redeploy the frontend.

© 2026 Chandu Capital Finance. All Rights Reserved. Copyright © Chandu
