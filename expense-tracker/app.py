"""
Expense Tracker System — FastAPI backend
Provides CRUD operations for transactions and SQL-driven
monthly / category-wise financial reports, backed by MySQL.
"""
import os
from datetime import date
from typing import Optional, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field
from werkzeug.security import generate_password_hash  # tiny dep-free alt below if unavailable
import mysql.connector
from mysql.connector import pooling
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Expense Tracker System")
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "user": os.getenv("DB_USER", "root"),
    "password": os.getenv("DB_PASSWORD", ""),
    "database": os.getenv("DB_NAME", "expense_tracker"),
}

DEMO_USER_ID = 1  # single-user demo; swap for real auth/session to go multi-user

pool = pooling.MySQLConnectionPool(pool_name="expense_pool", pool_size=5, **DB_CONFIG)


def get_conn():
    return pool.get_connection()


def ensure_demo_user():
    """Set a real password hash for the seeded demo user on first run."""
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT password_hash FROM users WHERE id = %s", (DEMO_USER_ID,))
    row = cur.fetchone()
    if row and row[0] == "placeholder":
        cur.execute(
            "UPDATE users SET password_hash = %s WHERE id = %s",
            (generate_password_hash("demo1234"), DEMO_USER_ID),
        )
        conn.commit()
    cur.close()
    conn.close()


@app.on_event("startup")
def on_startup():
    ensure_demo_user()


# ---------- Schemas ----------

class TransactionIn(BaseModel):
    type: Literal["income", "expense"]
    category: str = Field(min_length=1, max_length=60)
    amount: float = Field(gt=0)
    description: Optional[str] = ""
    txn_date: date


class TransactionUpdate(BaseModel):
    type: Optional[Literal["income", "expense"]] = None
    category: Optional[str] = Field(default=None, min_length=1, max_length=60)
    amount: Optional[float] = Field(default=None, gt=0)
    description: Optional[str] = None
    txn_date: Optional[date] = None


# ---------- Pages ----------

@app.get("/", response_class=HTMLResponse)
def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})


# ---------- CRUD: Transactions ----------

@app.get("/api/transactions")
def list_transactions(
    month: Optional[str] = Query(None, description="Filter by YYYY-MM"),
    type: Optional[Literal["income", "expense"]] = None,
    category: Optional[str] = None,
):
    query = "SELECT id, type, category, amount, description, txn_date FROM transactions WHERE user_id = %s"
    params = [DEMO_USER_ID]

    if month:
        query += " AND DATE_FORMAT(txn_date, '%Y-%m') = %s"
        params.append(month)
    if type:
        query += " AND type = %s"
        params.append(type)
    if category:
        query += " AND category = %s"
        params.append(category)

    query += " ORDER BY txn_date DESC, id DESC"

    conn = get_conn()
    cur = conn.cursor(dictionary=True)
    cur.execute(query, params)
    rows = cur.fetchall()
    cur.close()
    conn.close()

    for r in rows:
        r["amount"] = float(r["amount"])
        r["txn_date"] = r["txn_date"].isoformat()
    return rows


@app.post("/api/transactions", status_code=201)
def create_transaction(txn: TransactionIn):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """INSERT INTO transactions (user_id, type, category, amount, description, txn_date)
           VALUES (%s, %s, %s, %s, %s, %s)""",
        (DEMO_USER_ID, txn.type, txn.category, txn.amount, txn.description or "", txn.txn_date),
    )
    conn.commit()
    new_id = cur.lastrowid
    cur.close()
    conn.close()
    return {"id": new_id, "message": "Transaction created"}


@app.put("/api/transactions/{txn_id}")
def update_transaction(txn_id: int, txn: TransactionUpdate):
    data = txn.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No fields to update")

    fields = [f"{key} = %s" for key in data]
    params = list(data.values()) + [txn_id, DEMO_USER_ID]

    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        f"UPDATE transactions SET {', '.join(fields)} WHERE id = %s AND user_id = %s",
        params,
    )
    conn.commit()
    affected = cur.rowcount
    cur.close()
    conn.close()
    if affected == 0:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return {"message": "Transaction updated"}


@app.delete("/api/transactions/{txn_id}")
def delete_transaction(txn_id: int):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("DELETE FROM transactions WHERE id = %s AND user_id = %s", (txn_id, DEMO_USER_ID))
    conn.commit()
    affected = cur.rowcount
    cur.close()
    conn.close()
    if affected == 0:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return {"message": "Transaction deleted"}


# ---------- Reports ----------

@app.get("/api/summary")
def summary():
    """Overall totals + category-wise breakdown + monthly trend, all via SQL aggregation."""
    conn = get_conn()
    cur = conn.cursor(dictionary=True)

    cur.execute(
        """SELECT
             COALESCE(SUM(CASE WHEN type = 'income'  THEN amount END), 0) AS total_income,
             COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS total_expense
           FROM transactions WHERE user_id = %s""",
        (DEMO_USER_ID,),
    )
    totals = cur.fetchone()
    totals = {k: float(v) for k, v in totals.items()}
    totals["balance"] = totals["total_income"] - totals["total_expense"]

    cur.execute(
        """SELECT category, SUM(amount) AS total
           FROM transactions
           WHERE user_id = %s AND type = 'expense'
           GROUP BY category
           ORDER BY total DESC""",
        (DEMO_USER_ID,),
    )
    by_category = [{"category": r["category"], "total": float(r["total"])} for r in cur.fetchall()]

    cur.execute(
        """SELECT DATE_FORMAT(txn_date, '%Y-%m') AS month,
                  SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END) AS income,
                  SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expense
           FROM transactions
           WHERE user_id = %s
           GROUP BY month
           ORDER BY month""",
        (DEMO_USER_ID,),
    )
    monthly = [{"month": r["month"], "income": float(r["income"]), "expense": float(r["expense"])}
               for r in cur.fetchall()]

    cur.close()
    conn.close()
    return {"totals": totals, "by_category": by_category, "monthly": monthly}


# Run with: uvicorn app:app --reload --port 5000
