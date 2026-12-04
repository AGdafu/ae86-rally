"""Serve the game and its shared Fir Pass time trials (Python standard library)."""
import argparse
import contextlib
import functools
import hashlib
import hmac
import json
import math
import re
import secrets
import sqlite3
import time
import webbrowser
import zlib
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
API = "/api/trials/"
VEHICLES = {"ae86": "ae86", "delta_loose": "rally1", "fe_redline": "fe"}
# World X/Z of the four Fir Pass timing gates, in driving order.
GATES = [(-17.75, -38.00), (55.45, -63.74), (59.21, 4.42), (26.39, 63.25)]
MAX_BODY = 8 * 1024 * 1024


class Rejected(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


def prepare_database(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with contextlib.closing(sqlite3.connect(path)) as db:
        db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS drivers (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE,
                salt BLOB NOT NULL, verifier BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, driver INTEGER NOT NULL, expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS bests (
                driver INTEGER PRIMARY KEY, millis INTEGER NOT NULL, vehicle TEXT NOT NULL,
                replay BLOB NOT NULL);
        """)


def verifier(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


def validated_lap(lap):
    def number(v):
        return type(v) in (int, float) and -1e7 < v < 1e7

    if not isinstance(lap, dict):
        raise Rejected(400, "缺少圈速回放")
    vehicle, duration, points = (lap.get(k) for k in ("vehicleId", "lapTime", "points"))
    if not isinstance(vehicle, str) or vehicle not in VEHICLES or not number(duration) or not 10 < duration <= 7200:
        raise Rejected(400, "圈速或车型无效")
    if not isinstance(points, list) or not 3 <= len(points) <= 80000:
        raise Rejected(400, "回放不完整")
    previous, gate = -1, 0
    for sample in points:
        if not isinstance(sample, dict) or not all(number(sample.get(k)) for k in ("t", "x", "y", "z", "p")):
            raise Rejected(400, "轨迹坐标无效")
        t, x, z, q = sample["t"], sample["x"], sample["z"], sample.get("q")
        if not previous < t <= duration or not isinstance(q, list) or len(q) != 4 or not all(map(number, q)) or abs(sum(v*v for v in q)-1) > .02:
            raise Rejected(400, "回放时间或朝向无效")
        if gate < len(GATES) and math.hypot(x-GATES[gate][0], z-GATES[gate][1]) < 22:
            gate += 1
        previous = t
    ends = (points[0], points[-1])
    if (points[0]["t"] != 0 or previous != duration or gate != len(GATES)
            or any(math.hypot(s["x"] + 47, s["z"] - 38) > 10 for s in ends)):
        raise Rejected(400, "回放缺少起终点或赛道检查点")
    return {"vehicleId": vehicle, "model": VEHICLES[vehicle], "lapTime": duration, "points": points}


class RallyHandler(SimpleHTTPRequestHandler):
    def reply(self, status, body, cookie=None):
        data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith(API):
            self.handle_api(False)
        else:
            super().do_GET()

    def do_POST(self):
        self.handle_api(True)

    def handle_api(self, post):
        try:
            with contextlib.closing(sqlite3.connect(self.server.database, timeout=10)) as db, db:
                body, cookie = self.route(db, post)
            self.reply(200, body, cookie)
        except Rejected as err:
            self.reply(err.status, {"error": str(err)})

    def route(self, db, post):
        path = urlsplit(self.path).path
        cookies = SimpleCookie(self.headers.get("Cookie", ""))
        item = cookies.get("rally_session")
        digest = hashlib.sha256((item.value if item else "").encode()).hexdigest()
        user = db.execute("""SELECT drivers.id, name FROM sessions JOIN drivers ON drivers.id=driver
                             WHERE token=? AND expires>?""", (digest, time.time())).fetchone()
        if not post:
            if path == API+"session":
                return {"user": {"id": user[0], "name": user[1]} if user else None}, None
            if path == API+"fir_pass":
                rows = db.execute("""SELECT driver, name, millis, vehicle FROM bests JOIN drivers
                    ON driver=drivers.id ORDER BY millis, driver""")
                return {"entries": [dict(zip(("id", "name", "millis", "vehicleId"), r)) for r in rows]}, None
            match = re.fullmatch(API+r"fir_pass/(\d{1,15})", path)
            if match:
                row = db.execute("SELECT replay FROM bests WHERE driver=?", (int(match[1]),)).fetchone()
                if row:
                    return json.loads(zlib.decompress(row[0])), None
            raise Rejected(404, "找不到这条纪录")

        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc != self.headers.get("Host"):
            raise Rejected(403, "请求来源无效")
        if self.headers.get_content_type() != "application/json":
            raise Rejected(415, "需要 JSON 数据")
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or not 0 < int(size) <= MAX_BODY:
            raise Rejected(413, "数据大小超出限制")
        try:
            data = json.loads(self.rfile.read(int(size)))
        except (ValueError, UnicodeError):
            raise Rejected(400, "数据格式无效")
        if not isinstance(data, dict):
            raise Rejected(400, "数据格式无效")
        attrs = "; Path=/api/trials/; HttpOnly; SameSite=Strict"
        if self.headers.get("Origin", "").startswith("https://"):
            attrs += "; Secure"
        if path in (API+"register", API+"login"):
            name, password = data.get("name"), data.get("password")
            if not isinstance(name, str) or not re.fullmatch(r"[\w-]{2,20}", name.strip()) or not isinstance(password, str) or not 8 <= len(password) <= 128:
                raise Rejected(400, "车手名需 2–20 个字，可用中英文、数字、下划线和短横线。密码需 8–128 位。")
            name = name.strip()
            if path == API+"register":
                salt = secrets.token_bytes(16)
                try:
                    uid = db.execute("INSERT INTO drivers(name,login,salt,verifier) VALUES(?,?,?,?)",
                                     (name, name.casefold(), salt, verifier(password, salt))).lastrowid
                except sqlite3.IntegrityError:
                    raise Rejected(409, "这个车手名已被使用")
            else:
                row = db.execute("SELECT id,name,salt,verifier FROM drivers WHERE login=?", (name.casefold(),)).fetchone()
                if not row or not hmac.compare_digest(verifier(password, row[2]), row[3]):
                    raise Rejected(401, "车手名或密码有误")
                uid, name = row[:2]
            token = secrets.token_urlsafe(32)
            db.execute("DELETE FROM sessions WHERE token=? OR expires<=?", (digest, time.time()))
            db.execute("INSERT INTO sessions VALUES(?,?,?)", (hashlib.sha256(token.encode()).hexdigest(), uid, int(time.time())+2592000))
            return {"user": {"id": uid, "name": name}}, "rally_session="+token+"; Max-Age=2592000"+attrs
        if path == API+"logout":
            db.execute("DELETE FROM sessions WHERE token=?", (digest,))
            return {}, "rally_session=; Max-Age=0"+attrs
        if path == API+"fir_pass":
            if not user or user[0] != data.get("driver"):
                raise Rejected(401, "请登录完成本圈的车手账号")
            lap = validated_lap(data.get("lap"))
            millis = round(lap["lapTime"]*1000)
            blob = zlib.compress(json.dumps(lap, separators=(",", ":")).encode(), 3)
            saved = db.execute("""INSERT INTO bests VALUES(?,?,?,?) ON CONFLICT(driver) DO UPDATE SET
                millis=excluded.millis, vehicle=excluded.vehicle, replay=excluded.replay
                WHERE excluded.millis < bests.millis""", (user[0], millis, lap["vehicleId"], blob)).rowcount
            return {"improved": bool(saved)}, None
        raise Rejected(404, "找不到接口")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18976)
    parser.add_argument("--directory", type=Path, default=ROOT/"WebGridTest")
    parser.add_argument("--database", type=Path, default=ROOT/"rally-data"/"trials.sqlite3")
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    prepare_database(args.database)
    with ThreadingHTTPServer((args.bind, args.port), functools.partial(RallyHandler, directory=str(args.directory))) as server:
        server.database = args.database
        if args.open:
            webbrowser.open(f"http://127.0.0.1:{args.port}/?track=fir_pass")
        server.serve_forever()
