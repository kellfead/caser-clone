import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path

import server


class AuthApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        server.DATABASE = Path(cls.temp_dir.name) / "accounts.sqlite3"
        server.ADMIN_PASSWORD = "test-admin-password-123"
        server.ALLOWED_ORIGIN = ""
        server.initialize_database()
        cls.httpd = server.CaserHTTPServer(("127.0.0.1", 0), server.CaserHandler)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        cls.port = cls.httpd.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join()
        cls.temp_dir.cleanup()

    def setUp(self):
        with server.request_lock:
            server.requests_by_ip.clear()

    def request(self, path, payload=None, cookie=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port)
        body = json.dumps(payload) if payload is not None else None
        headers = {}
        if body is not None:
            headers["Content-Type"] = "application/json"
        if cookie:
            headers["Cookie"] = cookie
        connection.request("POST" if body is not None or path == "/api/logout" else "GET",
                           path, body=body, headers=headers)
        response = connection.getresponse()
        data = response.read()
        result = json.loads(data) if response.getheader("Content-Type", "").startswith(
            "application/json"
        ) else None
        response_headers = dict(response.getheaders())
        connection.close()
        return response.status, result, response_headers

    def test_registration_hashes_password_and_sets_http_only_session(self):
        status, result, headers = self.request(
            "/api/register", {"username": "player_1", "password": "secure-password"}
        )
        self.assertEqual(status, 200)
        self.assertEqual(result["user"]["username"], "player_1")
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        self.assertNotIn("secure-password", headers["Set-Cookie"])

        with server.connect_db() as connection:
            stored = connection.execute(
                "SELECT password_hash FROM users WHERE username = 'player_1'"
            ).fetchone()["password_hash"]
        self.assertTrue(stored.startswith("pbkdf2_sha256$"))
        self.assertNotIn("secure-password", stored)
        cookie = headers["Set-Cookie"].split(";", 1)[0]
        status, session, _ = self.request("/api/session", cookie=cookie)
        self.assertEqual(status, 200)
        self.assertEqual(session["user"]["username"], "player_1")

    def test_registration_rejects_duplicate_and_weak_password(self):
        self.request("/api/register", {"username": "player_2", "password": "long-password"})
        status, duplicate, _ = self.request(
            "/api/register", {"username": "PLAYER_2", "password": "another-password"}
        )
        self.assertEqual(status, 409)
        self.assertIn("занят", duplicate["error"])

        status, weak, _ = self.request(
            "/api/register", {"username": "player_3", "password": "short"}
        )
        self.assertEqual(status, 400)
        self.assertIn("10", weak["error"])

    def test_admin_can_list_users_but_regular_users_cannot(self):
        self.request("/api/register", {"username": "visible_user", "password": "secure-password"})
        status, denied, _ = self.request("/api/admin/users")
        self.assertEqual(status, 403)
        self.assertIn("администратора", denied["error"])

        status, admin, headers = self.request(
            "/api/login", {"username": "admin", "password": server.ADMIN_PASSWORD}
        )
        self.assertEqual(status, 200)
        self.assertEqual(admin["user"]["role"], "admin")
        cookie = headers["Set-Cookie"].split(";", 1)[0]
        status, result, _ = self.request("/api/admin/users", cookie=cookie)
        self.assertEqual(status, 200)
        self.assertEqual([user["username"] for user in result["users"]], ["visible_user"])
        self.assertNotIn("password", json.dumps(result))

    def test_logout_invalidates_session(self):
        _, _, headers = self.request(
            "/api/register", {"username": "logout_user", "password": "secure-password"}
        )
        cookie = headers["Set-Cookie"].split(";", 1)[0]
        status, _, _ = self.request("/api/logout", cookie=cookie)
        self.assertEqual(status, 200)
        status, session, _ = self.request("/api/session", cookie=cookie)
        self.assertEqual(status, 200)
        self.assertIsNone(session["user"])

    def test_database_and_its_directory_are_not_public_files(self):
        previous_database = server.DATABASE
        private_dir = Path(tempfile.mkdtemp(dir=server.ROOT))
        try:
            server.DATABASE = private_dir / "accounts.sqlite3"
            server.initialize_database()
            connection = http.client.HTTPConnection("127.0.0.1", self.port)
            connection.request("GET", f"/{private_dir.name}/accounts.sqlite3")
            response = connection.getresponse()
            response.read()
            self.assertEqual(response.status, 404)
            connection.close()

            connection = http.client.HTTPConnection("127.0.0.1", self.port)
            connection.request("GET", f"/{private_dir.name}/")
            response = connection.getresponse()
            response.read()
            self.assertEqual(response.status, 404)
            connection.close()
        finally:
            server.DATABASE = previous_database
            for path in private_dir.iterdir():
                path.unlink()
            private_dir.rmdir()

    def test_server_does_not_publish_repository_internals(self):
        for path in ("/server.py", "/README.md", "/.git/config", "/tests/"):
            connection = http.client.HTTPConnection("127.0.0.1", self.port)
            connection.request("GET", path)
            response = connection.getresponse()
            response.read()
            self.assertEqual(response.status, 404, path)
            connection.close()

    def test_site_and_required_assets_are_served(self):
        for path in ("/", "/css/style.css", "/js/auth.js", "/data/cases_db.json"):
            connection = http.client.HTTPConnection("127.0.0.1", self.port)
            connection.request("GET", path)
            response = connection.getresponse()
            response.read()
            self.assertEqual(response.status, 200, path)
            connection.close()


if __name__ == "__main__":
    unittest.main()
