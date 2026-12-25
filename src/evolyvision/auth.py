"""Accès par mot de passe unique : cookie signé, valable 30 jours. Changer le mot de passe déconnecte tout le monde."""

import hashlib
import hmac
import os
import secrets
import time
from collections import defaultdict, deque
from http.cookies import CookieError, SimpleCookie
from pathlib import Path

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

MIN_LENGTH = 12
SESSION_SECONDS = 30 * 24 * 3600
MAX_FAILURES, WINDOW_SECONDS = 5, 15 * 60
OPEN_PATHS = {"/api/connexion", "/api/sante"}
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
                               "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; "
                               "form-action 'self'; frame-ancestors 'none'",
}


class Access:
    def __init__(self, password: str, folder: Path):
        if len(password) < MIN_LENGTH:
            raise ValueError(f"mot de passe trop court, {MIN_LENGTH} caractères au moins")
        self._password = password.encode()
        path = folder / "cle_session"
        if not path.exists():
            with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as target:
                target.write(secrets.token_bytes(32))
        self._key = hmac.digest(path.read_bytes(), self._password, "sha256")
        self._failures: dict[str, deque[float]] = defaultdict(deque)

    def blocked(self, address: str) -> bool:
        limit = time.monotonic() - WINDOW_SECONDS
        for known in list(self._failures):
            failures = self._failures[known]
            while failures and failures[0] < limit:
                failures.popleft()
            if not failures:
                del self._failures[known]
        return len(self._failures.get(address, ())) >= MAX_FAILURES

    def check(self, address: str, password: str) -> bool:
        if hmac.compare_digest(password.encode(), self._password):
            self._failures.pop(address, None)
            return True
        self._failures[address].append(time.monotonic())
        return False

    def _sign(self, expiry: str) -> str:
        return hmac.new(self._key, expiry.encode(), hashlib.sha256).hexdigest()

    def new_session(self) -> str:
        expiry = str(int(time.time()) + SESSION_SECONDS)
        return f"{expiry}.{self._sign(expiry)}"

    def valid(self, session: str) -> bool:
        expiry, _, signature = session.partition(".")
        # Signature d'abord : ensuite, `expiry` est forcément un nombre écrit par nous.
        return hmac.compare_digest(signature.encode(), self._sign(expiry).encode()) and int(expiry) > time.time()


def cookie_name(scheme: str) -> str:
    # « __Host- » : le navigateur refuse que ce cookie soit posé ou lu par un autre sous-domaine.
    return "__Host-evolyvision" if scheme == "https" else "evolyvision"


class Guard:
    """Refuse toute l'API sans session, avant même de lire le corps de la requête."""

    def __init__(self, app, access: Access):
        self.app, self.access = app, access

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(SECURITY_HEADERS)
            await send(message)

        path = scope["path"]
        if path.startswith("/api") and path not in OPEN_PATHS and not self._connected(scope):
            refusal = JSONResponse({"detail": "Connexion nécessaire."}, 401)
            await refusal(scope, receive, send_with_headers)
            return
        await self.app(scope, receive, send_with_headers)

    def _connected(self, scope) -> bool:
        try:
            cookies = SimpleCookie(Headers(scope=scope).get("cookie", ""))
        except CookieError:
            return False
        session = cookies.get(cookie_name(scope["scheme"]))
        return session is not None and self.access.valid(session.value)
