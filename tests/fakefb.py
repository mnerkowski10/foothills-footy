"""An in-memory stand-in for Firebase Auth + Firestore REST, plugged into Playwright with context.route.
Several browser contexts can share one FakeFB (two phones on one family account).
It enforces the same checks as firebase/firestore.rules."""
import json
import re
import threading
import urllib.parse

CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
}
PLAYER_KEYS = {"name", "color", "stats", "weeks", "moves", "badges", "recent", "playlists", "created", "updatedAt"}


def plain(v):
    if v is None:
        return None
    for k, f in (("integerValue", int), ("doubleValue", float), ("stringValue", str), ("booleanValue", bool)):
        if k in v:
            return f(v[k])
    if "arrayValue" in v:
        return [plain(x) for x in v["arrayValue"].get("values", [])]
    if "mapValue" in v:
        return {k: plain(x) for k, x in v["mapValue"].get("fields", {}).items()}
    return None


class FakeFB:
    def __init__(self):
        self.docs = {}       # "users/u1/players/abc" -> fields
        self.tokens = {}     # token -> uid
        self.emails = {}     # email -> (password, uid)
        self.resets = []
        self.n = 0
        self.lock = threading.Lock()
        self.calls = []
        self.down = False

    def data(self, path):
        d = self.docs.get(path)
        return None if d is None else {k: plain(v) for k, v in d.items()}

    def players(self, uid):
        pre = f"users/{uid}/players/"
        return {k[len(pre):]: self.data(k) for k in self.docs if k.startswith(pre) and k.count("/") == 3}

    def _new_uid(self):
        self.n += 1
        return f"u{self.n}x"

    def _tok(self, uid):
        self.n += 1
        t = f"tok-{uid}-{self.n}"
        self.tokens[t] = uid
        return t

    def _allowed(self, uid, path, fields):
        seg = path.split("/")
        if len(seg) == 4 and seg[0] == "users" and seg[2] == "players":
            name = plain(fields.get("name")) if fields is not None else "x"
            return (seg[1] == uid and re.match(r"^[a-z0-9]{6,24}$", seg[3]) is not None
                    and isinstance(name, str) and 0 < len(name) <= 20
                    and (fields is None or set(fields) <= PLAYER_KEYS))
        if len(seg) == 2 and seg[0] == "users":
            return seg[1] == uid
        return False

    def handle(self, route):
        req = route.request
        if req.method == "OPTIONS":
            return route.fulfill(status=204, headers=CORS, body="")
        if self.down:
            return route.abort()
        with self.lock:
            status, body = self._handle(req)
        self.calls.append((req.method, req.url.split("?")[0], status))
        route.fulfill(status=status, headers={**CORS, "Content-Type": "application/json"}, body=json.dumps(body))

    def _auth_ok(self, uid, email=None):
        return 200, {"localId": uid, "email": email or "", "idToken": self._tok(uid), "refreshToken": "ref-" + uid, "expiresIn": "3600"}

    def _handle(self, req):
        u = urllib.parse.urlparse(req.url)
        if "identitytoolkit" in u.netloc:
            body = json.loads(req.post_data or "{}")
            op = u.path.rsplit("/", 1)[-1]
            err = lambda m: (400, {"error": {"message": m}})
            if op == "accounts:signUp":
                email, pw = body.get("email"), body.get("password", "")
                if email:
                    if email in self.emails:
                        return err("EMAIL_EXISTS")
                    if len(pw) < 6:
                        return err("WEAK_PASSWORD : Password should be at least 6 characters")
                    uid = self.tokens.get(body["idToken"]) if body.get("idToken") else self._new_uid()
                    if uid is None:
                        return err("INVALID_ID_TOKEN")
                    self.emails[email] = (pw, uid)
                    return self._auth_ok(uid, email)
                return self._auth_ok(self._new_uid())
            if op == "accounts:signInWithPassword":
                e = self.emails.get(body.get("email"))
                if not e or e[0] != body.get("password"):
                    return err("INVALID_LOGIN_CREDENTIALS")
                return self._auth_ok(e[1], body["email"])
            if op == "accounts:sendOobCode":
                self.resets.append(body.get("email"))
                return 200, {"email": body.get("email")}
            return err("UNKNOWN")
        if "securetoken" in u.netloc:
            form = urllib.parse.parse_qs(req.post_data or "")
            uid = form.get("refresh_token", [""])[0].replace("ref-", "", 1)
            return 200, {"user_id": uid, "id_token": self._tok(uid), "refresh_token": "ref-" + uid, "expires_in": "3600"}

        uid = self.tokens.get((req.headers.get("authorization") or "").replace("Bearer ", ""))
        if uid is None:
            return 401, {"error": {"code": 401, "status": "UNAUTHENTICATED", "message": "UNAUTHENTICATED"}}
        path = urllib.parse.unquote(u.path.split("/documents", 1)[1]).strip("/")
        denied = 403, {"error": {"code": 403, "status": "PERMISSION_DENIED", "message": "Missing or insufficient permissions."}}
        seg = path.split("/")
        if req.method == "GET" and len(seg) % 2 == 1:          # list a collection
            if not (len(seg) == 3 and seg[0] == "users" and seg[1] == uid):
                return denied
            pre = path + "/"
            docs = [{"name": "projects/foothills-skills/databases/(default)/documents/" + k, "fields": v}
                    for k, v in sorted(self.docs.items()) if k.startswith(pre) and k.count("/") == path.count("/") + 1]
            return 200, ({"documents": docs} if docs else {})
        if req.method == "GET":
            if not self._allowed(uid, path, None):
                return denied
            if path not in self.docs:
                return 404, {"error": {"code": 404, "status": "NOT_FOUND", "message": "not found"}}
            return 200, {"name": path, "fields": self.docs[path]}
        if req.method == "PATCH":
            fields = json.loads(req.post_data or "{}").get("fields", {})
            if not self._allowed(uid, path, fields):
                return denied
            self.docs[path] = fields
            return 200, {"name": path, "fields": fields}
        if req.method == "DELETE":
            if not self._allowed(uid, path, None):
                return denied
            self.docs.pop(path, None)
            return 200, {}
        return 400, {"error": {"message": "bad request"}}
