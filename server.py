#!/usr/bin/env python3
"""SQLite-backed authentication API and static file server for Caser Clone."""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.environ.get("CASER_DATABASE", ROOT / "instance" / "caser.sqlite3"))
ADMIN_PASSWORD = os.environ.get("CASER_ADMIN_PASSWORD", "")
ALLOWED_ORIGIN = os.environ.get("CASER_ALLOWED_ORIGIN", "").rstrip("/")
SESSION_SECONDS = 7 * 24 * 60 * 60
PASSWORD_ITERATIONS = 310_000
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_]{3,24}$")
RATE_LIMIT = 12
RATE_WINDOW_SECONDS = 60
requests_by_ip = {}
request_lock = threading.Lock()


@contextmanager
def connect_db():
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 10000")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
    )
    return "pbkdf2_sha256${}${}${}".format(
        PASSWORD_ITERATIONS,
        base64.urlsafe_b64encode(salt).decode("ascii"),
        base64.urlsafe_b64encode(digest).decode("ascii"),
    )


def verify_password(password, encoded):
    try:
        algorithm, iterations, salt, expected = encoded.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            base64.urlsafe_b64decode(salt),
            int(iterations),
        )
        return hmac.compare_digest(
            actual, base64.urlsafe_b64decode(expected)
        )
    except (ValueError, TypeError):
        return False


def initialize_database():
    if len(ADMIN_PASSWORD) < 12:
        raise RuntimeError(
            "Set CASER_ADMIN_PASSWORD to a password with at least 12 characters."
        )
    with connect_db() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user'
                    CHECK (role IN ('user', 'admin')),
                created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
            """
        )
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),))
        existing_admin = connection.execute(
            "SELECT id FROM users WHERE username = 'admin'"
        ).fetchone()
        if existing_admin:
            connection.execute(
                "UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?",
                (hash_password(ADMIN_PASSWORD), existing_admin["id"]),
            )
        else:
            connection.execute(
                "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')",
                ("admin", hash_password(ADMIN_PASSWORD)),
            )


def user_payload(row):
    return {
        "id": row["id"],
        "username": row["username"],
        "role": row["role"],
        "createdAt": row["created_at"],
    }


def token_digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class CaserHandler(SimpleHTTPRequestHandler):
    server_version = "CaserClone/1.0"

    def translate_path(self, path):
        resolved = Path(super().translate_path(path)).resolve()
        database = DATABASE.resolve()
        database_dir = database.parent
        if resolved == database or (
            resolved.parent == database_dir
            and resolved.name.startswith(database.name + "-")
        ) or (
            database_dir != ROOT
            and database_dir.is_relative_to(ROOT)
            and (resolved == database_dir or database_dir in resolved.parents)
        ):
            return str(ROOT / "__private_database__")
        try:
            relative = resolved.relative_to(ROOT)
        except ValueError:
            return str(ROOT / "__not_public__")
        if any(part.startswith(".") for part in relative.parts) or (
            relative.parts and relative.parts[0] not in {"assets", "css", "data", "index.html", "js"}
        ):
            return str(ROOT / "__not_public__")
        return str(resolved)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            super().log_message(fmt, *args)

    def do_OPTIONS(self):
        if not self.path.startswith("/api/"):
            self.send_error(404)
            return
        origin = self.headers.get("Origin", "")
        if ALLOWED_ORIGIN and origin.rstrip("/") != ALLOWED_ORIGIN:
            self.send_error(403, "Origin is not allowed")
            return
        self.send_response(204)
        self.add_cors_headers(origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            self.send_json(200, {"ok": True})
        elif path == "/api/session":
            user = self.current_user()
            self.send_json(200, {"user": user})
        elif path == "/api/admin/users":
            user = self.current_user()
            if not user or user["role"] != "admin":
                self.send_json(403, {"error": "Доступ только для администратора."})
                return
            with connect_db() as connection:
                users = connection.execute(
                    "SELECT id, username, role, created_at FROM users "
                    "WHERE role = 'user' ORDER BY created_at DESC, id DESC"
                ).fetchall()
            self.send_json(200, {"users": [user_payload(row) for row in users]})
        else:
            super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ("/api/register", "/api/login", "/api/logout"):
            self.send_json(404, {"error": "Маршрут не найден."})
            return
        if not self.origin_is_allowed():
            self.send_json(403, {"error": "Запрос с этого сайта запрещён."})
            return
        if path != "/api/logout" and not self.within_rate_limit():
            self.send_json(429, {"error": "Слишком много попыток. Попробуйте позже."})
            return

        if path == "/api/logout":
            token = self.cookie_value("caser_session")
            if token:
                with connect_db() as connection:
                    connection.execute(
                        "DELETE FROM sessions WHERE token_hash = ?", (token_digest(token),)
                    )
            self.send_json(200, {"ok": True}, clear_cookie=True)
            return

        payload = self.read_json()
        if payload is None:
            self.send_json(400, {"error": "Проверьте данные формы."})
            return
        username = payload.get("username", "")
        password = payload.get("password", "")
        if not isinstance(username, str) or not isinstance(password, str):
            self.send_json(400, {"error": "Проверьте данные формы."})
            return

        if path == "/api/register":
            if not USERNAME_PATTERN.fullmatch(username):
                self.send_json(
                    400,
                    {"error": "Логин: от 3 до 24 символов, только латиница, цифры и _."},
                )
                return
            if len(password) < 10 or len(password) > 256:
                self.send_json(400, {"error": "Пароль должен содержать от 10 до 256 символов."})
                return
            if username.casefold() == "admin":
                self.send_json(400, {"error": "Этот логин зарезервирован."})
                return
            try:
                with connect_db() as connection:
                    cursor = connection.execute(
                        "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                        (username, hash_password(password)),
                    )
                    row = connection.execute(
                        "SELECT id, username, role, created_at FROM users WHERE id = ?",
                        (cursor.lastrowid,),
                    ).fetchone()
            except sqlite3.IntegrityError:
                self.send_json(409, {"error": "Такой логин уже занят."})
                return
        else:
            if len(username) > 64 or len(password) > 256:
                self.send_json(400, {"error": "Проверьте данные формы."})
                return
            with connect_db() as connection:
                row = connection.execute(
                    "SELECT id, username, password_hash, role, created_at "
                    "FROM users WHERE username = ?",
                    (username,),
                ).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                self.send_json(401, {"error": "Неверный логин или пароль."})
                return

        self.create_session(row)
        self.send_json(200, {"user": user_payload(row)}, set_cookie=True)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length < 1 or length > 4096:
            return None
        try:
            payload = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return None
        return payload if isinstance(payload, dict) else None

    def send_json(self, status, payload, set_cookie=False, clear_cookie=False):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.add_cors_headers(self.headers.get("Origin", ""))
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if set_cookie:
            self.send_header("Set-Cookie", self.session_cookie())
        elif clear_cookie:
            self.send_header(
                "Set-Cookie",
                "caser_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
            )
        self.end_headers()
        self.wfile.write(body)

    def add_cors_headers(self, origin):
        if origin and ALLOWED_ORIGIN and origin.rstrip("/") == ALLOWED_ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ALLOWED_ORIGIN)
            self.send_header("Access-Control-Allow-Credentials", "true")
            self.send_header("Vary", "Origin")

    def origin_is_allowed(self):
        origin = self.headers.get("Origin", "")
        if not origin:
            return True
        if ALLOWED_ORIGIN:
            return origin.rstrip("/") == ALLOWED_ORIGIN
        host = self.headers.get("Host", "")
        return origin.rstrip("/") in (f"http://{host}", f"https://{host}")

    def within_rate_limit(self):
        now = time.time()
        ip = self.client_address[0]
        with request_lock:
            attempts = [stamp for stamp in requests_by_ip.get(ip, []) if now - stamp < RATE_WINDOW_SECONDS]
            if len(attempts) >= RATE_LIMIT:
                requests_by_ip[ip] = attempts
                return False
            attempts.append(now)
            requests_by_ip[ip] = attempts
        return True

    def current_user(self):
        token = self.cookie_value("caser_session")
        if not token:
            return None
        with connect_db() as connection:
            row = connection.execute(
                "SELECT u.id, u.username, u.role, u.created_at "
                "FROM sessions s JOIN users u ON u.id = s.user_id "
                "WHERE s.token_hash = ? AND s.expires_at > ?",
                (token_digest(token), int(time.time())),
            ).fetchone()
        return user_payload(row) if row else None

    def cookie_value(self, name):
        cookie_header = self.headers.get("Cookie", "")
        for pair in cookie_header.split(";"):
            key, separator, value = pair.strip().partition("=")
            if separator and key == name:
                return value
        return ""

    def create_session(self, user):
        token = secrets.token_urlsafe(32)
        expires_at = int(time.time()) + SESSION_SECONDS
        with connect_db() as connection:
            connection.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (token_digest(token), user["id"], expires_at),
            )
        self._session_token = token

    def session_cookie(self):
        secure = self.headers.get("X-Forwarded-Proto", "").lower() == "https"
        same_site = "Lax"
        if ALLOWED_ORIGIN and self.headers.get("Origin", "").rstrip("/") != (
            self.headers.get("Host", "")
        ):
            same_site = "None"
            secure = True
        cookie = (
            f"caser_session={self._session_token}; Path=/; HttpOnly; "
            f"SameSite={same_site}; Max-Age={SESSION_SECONDS}"
        )
        return cookie + ("; Secure" if secure else "")


class CaserHTTPServer(ThreadingHTTPServer):
    daemon_threads = True


def main():
    initialize_database()
    os.chdir(ROOT)
    port = int(os.environ.get("PORT", "8080"))
    host = os.environ.get("HOST", "127.0.0.1")
    server = CaserHTTPServer((host, port), CaserHandler)
    print(f"Caser Clone server: http://{host}:{port}")
    print(f"SQLite database: {DATABASE}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
