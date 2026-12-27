"""Chandu Capital Finance — Python (FastAPI) backend.

Serves the static frontend and provides:
  POST /api/register      create account (phone + password, hashed)
  POST /api/login         login, returns a signed token
  GET  /api/me            current user from token
  POST /api/enquiry       store a customer enquiry
  GET  /api/my-enquiries  enquiries for the logged-in phone number
  GET  /api/rates         live gold/silver rates (INR) with fallback
  GET  /api/health        health check

Run locally:
  pip install -r requirements.txt
  uvicorn main:app --host 0.0.0.0 --port 8000
Then open http://localhost:8000
"""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
import urllib.request
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

BASE = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("CCF_DB", BASE / "chandu.db"))
SECRET = os.environ.get("CCF_SECRET", "change-me-in-production-" + secrets.token_hex(8))
FRONTEND = BASE.parent / "frontend"

app = FastAPI(title="Chandu Capital Finance API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CCF_CORS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with closing(db()) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS enquiries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                service TEXT NOT NULL,
                amount REAL,
                message TEXT DEFAULT '',
                status TEXT DEFAULT 'Received',
                created_at TEXT NOT NULL
            );
            """
        )
        conn.commit()


init_db()


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000).hex()


def make_token(phone: str) -> str:
    payload = f"{phone}.{int(time.time()) + 30 * 24 * 3600}"
    sig = hmac.new(SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_token(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Please login first.")
    token = authorization[7:]
    try:
        phone, exp, sig = token.rsplit(".", 2)
    except ValueError:
        raise HTTPException(401, "Invalid session. Please login again.")
    expected = hmac.new(SECRET.encode(), f"{phone}.{exp}".encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected) or int(exp) < time.time():
        raise HTTPException(401, "Session expired. Please login again.")
    return phone


def clean_phone(value: str) -> str:
    digits = "".join(c for c in str(value) if c.isdigit())[-10:]
    if len(digits) != 10:
        raise ValueError("Please enter a valid 10-digit phone number.")
    return digits


class RegisterIn(BaseModel):
    name: str
    phone: str
    password: str

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return clean_phone(v)

    @field_validator("password")
    @classmethod
    def _password(cls, v):
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters.")
        return v


class LoginIn(BaseModel):
    phone: str
    password: str

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return clean_phone(v)


class EnquiryIn(BaseModel):
    name: str
    phone: str
    service: str
    amount: float | None = None
    message: str = ""

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return clean_phone(v)


@app.get("/api/health")
def health():
    return {"ok": True, "service": "Chandu Capital Finance API"}


@app.post("/api/register")
def register(data: RegisterIn):
    if not data.name.strip():
        raise HTTPException(400, "Please enter your full name.")
    salt = secrets.token_hex(16)
    with closing(db()) as conn:
        if conn.execute("SELECT 1 FROM users WHERE phone=?", (data.phone,)).fetchone():
            raise HTTPException(409, "This phone number is already registered. Please login.")
        conn.execute(
            "INSERT INTO users(name,phone,password_hash,salt,created_at) VALUES(?,?,?,?,?)",
            (data.name.strip(), data.phone, hash_password(data.password, salt), salt,
             datetime.now(timezone.utc).isoformat()),
        )
        conn.commit()
    return {"user": {"name": data.name.strip(), "phone": data.phone},
            "token": make_token(data.phone)}


@app.post("/api/login")
def login(data: LoginIn):
    with closing(db()) as conn:
        row = conn.execute("SELECT * FROM users WHERE phone=?", (data.phone,)).fetchone()
    if not row or not hmac.compare_digest(
            row["password_hash"], hash_password(data.password, row["salt"])):
        raise HTTPException(401, "Phone number or password is incorrect. New customer? Please register.")
    return {"user": {"name": row["name"], "phone": row["phone"]},
            "token": make_token(data.phone)}


@app.get("/api/me")
def me(authorization: str | None = Header(default=None)):
    phone = verify_token(authorization)
    with closing(db()) as conn:
        row = conn.execute("SELECT name,phone FROM users WHERE phone=?", (phone,)).fetchone()
    if not row:
        raise HTTPException(404, "Account not found.")
    return {"user": {"name": row["name"], "phone": row["phone"]}}


@app.post("/api/enquiry")
def enquiry(data: EnquiryIn):
    if not data.name.strip() or not data.service.strip():
        raise HTTPException(400, "Please fill your name and select a service.")
    with closing(db()) as conn:
        cur = conn.execute(
            "INSERT INTO enquiries(name,phone,service,amount,message,created_at) VALUES(?,?,?,?,?,?)",
            (data.name.strip(), data.phone, data.service.strip(), data.amount,
             data.message.strip(), datetime.now(timezone.utc).isoformat()),
        )
        conn.commit()
        enquiry_id = cur.lastrowid
    return {"ok": True, "id": enquiry_id, "status": "Received"}


@app.get("/api/my-enquiries")
def my_enquiries(authorization: str | None = Header(default=None)):
    phone = verify_token(authorization)
    with closing(db()) as conn:
        rows = conn.execute(
            "SELECT service,amount,message,status,created_at FROM enquiries "
            "WHERE phone=? ORDER BY id DESC LIMIT 50", (phone,)).fetchall()
    return {"enquiries": [dict(r) for r in rows]}


FALLBACK_RATES = {
    "gold": {"price_per_gram_24k": 12726, "price_per_gram_22k": 11665},
    "silver": {"price_per_gram": 165, "price_per_kg": 165000},
    "currency": "INR", "live": False,
    "note": "Last known Hyderabad rates (26 Dec 2026)",
}
_rates_cache = {"at": 0.0, "data": None}


@app.get("/api/rates")
def rates():
    """Live INR gold/silver rates from a free public source, cached 5 minutes."""
    if _rates_cache["data"] and time.time() - _rates_cache["at"] < 300:
        return _rates_cache["data"]
    try:
        req = urllib.request.Request(
            "https://vittarq.com/api/public/rates",
            headers={"User-Agent": "ChanduCapitalFinance/1.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        if data["gold"]["price_per_gram_24k"] > 1000 and data["silver"]["price_per_gram"] > 10:
            data["live"] = True
            _rates_cache.update(at=time.time(), data=data)
            return data
    except Exception:
        pass
    return _rates_cache["data"] or FALLBACK_RATES


if FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
