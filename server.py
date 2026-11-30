#!/usr/bin/env python3
"""Lightweight local HTTP server bridging the iPhone Web UI to budget_state.txt and expenses.csv."""

import csv
import datetime
import http.server
import json
import os
import socket
import socketserver

PORT = 8080
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(BASE_DIR, "budget_state.txt")
EXPENSES_FILE = os.path.join(BASE_DIR, "expenses.csv")


def load_budget_state():
    today = datetime.date.today()
    state = {
        "base_budget": 0.0,
        "current_budget": 0.0,
        "last_reset_month": today.month,
        "last_reset_year": today.year,
    }
    if not os.path.exists(STATE_FILE):
        save_budget_state(state)
        return state

    with open(STATE_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if "=" not in line:
                continue
            key, val = line.split("=", 1)
            if key == "base_budget":
                state["base_budget"] = float(val)
            elif key == "current_budget":
                state["current_budget"] = float(val)
            elif key == "last_reset_month":
                m = int(val)
                if 1 <= m <= 12:
                    state["last_reset_month"] = m
            elif key == "last_reset_year":
                y = int(val)
                if y >= 1970:
                    state["last_reset_year"] = y
    return state


def save_budget_state(state):
    with open(STATE_FILE, "w", encoding="utf-8") as f:
        f.write(f"base_budget={state['base_budget']:.3f}\n")
        f.write(f"current_budget={state['current_budget']:.3f}\n")
        f.write(f"last_reset_month={state['last_reset_month']}\n")
        f.write(f"last_reset_year={state['last_reset_year']}\n")


def load_expenses():
    expenses = []
    if not os.path.exists(EXPENSES_FILE):
        save_expenses(expenses)
        return expenses

    with open(EXPENSES_FILE, "r", encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        first = True
        for row in reader:
            if not row:
                continue
            if first:
                first = False
                if row[:3] == ["Category", "Description", "Amount"]:
                    continue
            if len(row) < 3:
                continue
            try:
                amount = float(row[2])
            except ValueError:
                continue
            expenses.append({
                "category": row[0],
                "description": row[1],
                "amount": round(amount, 3),
            })
    return expenses


def save_expenses(expenses):
    with open(EXPENSES_FILE, "w", encoding="utf-8", newline="") as f:
        f.write("Category,Description,Amount\n")
        for item in expenses:
            cat = item["category"].replace('"', '""')
            desc = item["description"].replace('"', '""')
            f.write(f'"{cat}","{desc}",{item["amount"]:.3f}\n')


def check_monthly_rollover(state, expenses):
    today = datetime.date.today()
    cur_total_months = today.year * 12 + today.month
    last_total_months = state["last_reset_year"] * 12 + state["last_reset_month"]
    months_diff = cur_total_months - last_total_months

    if (months_diff == 1 and today.day >= 5) or (months_diff >= 2):
        total_expenses = sum(e["amount"] for e in expenses)
        remaining = state["current_budget"] - total_expenses
        state["current_budget"] = round(state["base_budget"] + remaining, 3)
        if today.day >= 5:
            state["last_reset_month"] = today.month
            state["last_reset_year"] = today.year
        else:
            prev_month = today.month - 1
            prev_year = today.year
            if prev_month < 1:
                prev_month = 12
                prev_year -= 1
            state["last_reset_month"] = prev_month
            state["last_reset_year"] = prev_year

        expenses.clear()
        save_expenses(expenses)
        save_budget_state(state)
        return True, round(remaining, 3)
    return False, 0.0


class TrackerHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        if self.path.split("?")[0] == "/api/state":
            state = load_budget_state()
            expenses = load_expenses()
            rolled_over, prev_remaining = check_monthly_rollover(state, expenses)
            self.send_json(200, {
                "state": state,
                "expenses": expenses,
                "rollover": {
                    "applied": rolled_over,
                    "prev_remaining": prev_remaining,
                },
            })
            return
        super().do_GET()

    def do_POST(self):
        try:
            data = self.read_json_body() if int(self.headers.get("Content-Length", "0")) > 0 else {}
        except (ValueError, json.JSONDecodeError):
            self.send_json(400, {"error": "Invalid JSON body"})
            return

        if self.path == "/api/budget":
            try:
                new_base = float(data.get("base_budget", -1))
            except (TypeError, ValueError):
                self.send_json(400, {"error": "Invalid numeric amount"})
                return
            if new_base < 0:
                self.send_json(400, {"error": "Monthly base budget must be 0.00 or greater"})
                return

            state = load_budget_state()
            expenses = load_expenses()
            old_base = state["base_budget"]
            state["base_budget"] = round(new_base, 3)
            applied_now = False
            if len(expenses) == 0:
                if old_base == 0.0:
                    state["current_budget"] = round(state["current_budget"] + state["base_budget"], 3)
                    applied_now = True
                elif state["current_budget"] == old_base:
                    state["current_budget"] = state["base_budget"]
                    applied_now = True
            save_budget_state(state)
            self.send_json(200, {"state": state, "expenses": expenses, "applied_now": applied_now})
            return

        if self.path == "/api/expenses":
            try:
                amount = float(data.get("amount", 0))
            except (TypeError, ValueError):
                self.send_json(400, {"error": "Invalid numeric amount"})
                return
            category = str(data.get("category", "")).strip()[:63]
            description = str(data.get("description", "")).strip()[:127]
            if amount <= 0:
                self.send_json(400, {"error": "Amount must be greater than 0.000 TND"})
                return
            if not category:
                self.send_json(400, {"error": "Category cannot be empty"})
                return
            if not description:
                self.send_json(400, {"error": "Description cannot be empty"})
                return

            state = load_budget_state()
            expenses = load_expenses()
            expenses.append({
                "category": category,
                "description": description,
                "amount": round(amount, 3),
            })
            save_expenses(expenses)
            self.send_json(200, {"state": state, "expenses": expenses})
            return

        if self.path == "/api/reset":
            today = datetime.date.today()
            state = load_budget_state()
            expenses = load_expenses()
            total_expenses = sum(e["amount"] for e in expenses)
            remaining = round(state["current_budget"] - total_expenses, 3)
            carried_over = remaining if remaining > 0 else 0.0

            expenses = []
            state["base_budget"] = 0.0
            state["current_budget"] = carried_over
            state["last_reset_month"] = today.month
            state["last_reset_year"] = today.year
            save_expenses(expenses)
            save_budget_state(state)
            self.send_json(200, {
                "state": state,
                "expenses": expenses,
                "carried_over": carried_over,
            })
            return

        if self.path == "/api/hard-reset":
            today = datetime.date.today()
            expenses = []
            state = {
                "base_budget": 0.0,
                "current_budget": 0.0,
                "last_reset_month": today.month,
                "last_reset_year": today.year,
            }
            save_expenses(expenses)
            save_budget_state(state)
            self.send_json(200, {"state": state, "expenses": expenses})
            return

        self.send_json(404, {"error": "Not found"})


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


if __name__ == "__main__":
    host_local = f"{socket.gethostname()}.local"
    lan_ip = get_lan_ip()
    with ReusableTCPServer(("0.0.0.0", PORT), TrackerHandler) as httpd:
        print("Masroufi Server is running!")
        print(f"  Universal (any shared Wi-Fi/hotspot): http://{host_local}:{PORT}")
        print(f"  Current LAN IP:                       http://{lan_ip}:{PORT}")
        print(f"  Local PC:                             http://127.0.0.1:{PORT}")
        httpd.serve_forever()
