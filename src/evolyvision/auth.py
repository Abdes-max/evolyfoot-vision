"""Comptes des éducateurs : mots de passe, sessions de 30 jours et garde de l'API."""

import hashlib
import hmac
import secrets
import threading
import time
from collections import defaultdict, deque
from http.cookies import CookieError, SimpleCookie

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

from .langue import chosen, translate
from .store import Store

MIN_LENGTH = 12
SESSION_DAYS = 30
MAX_FAILURES, WINDOW_SECONDS = 5, 15 * 60
SHORT_SESSION_DAYS = 1  # sans « Rester connecté »
CONFIRMATION, RESET = "confirmation", "mot_de_passe"
LINK_HOURS, LINKS_PER_HOUR = {CONFIRMATION: 48, RESET: 1}, 3
OPEN_PATHS = {"/api/session", "/api/installation", "/api/connexion", "/api/inscription", "/api/sante",
              "/api/mot-de-passe-oublie", "/api/nouveau-mot-de-passe", "/api/confirmation"}
SHARED_PATH = "/api/partage/"  # clé d'EvolyFoot Coach, vérifiée par la route elle-même
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
                               "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; "
                               "form-action 'self'; frame-ancestors 'none'",
}
HTTPS_ONLY = {"Strict-Transport-Security": "max-age=31536000"}  # un an, sans engager les autres sous-domaines
_one_at_a_time = threading.Lock()  # une empreinte prend 32 Mo de mémoire


def _derive(password: str, salt: bytes) -> str:
    with _one_at_a_time:
        return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=2**26).hex()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_derive(password, salt)}"


_UNKNOWN = f"{'00' * 16}${'00' * 64}"


def check_password(password: str, stored: str | None) -> bool:
    """Même durée quand le compte n'existe pas, pour ne pas révéler quelles adresses en ont un."""
    salt, expected = (stored or _UNKNOWN).split("$")
    return hmac.compare_digest(_derive(password, bytes.fromhex(salt)), expected)


def temporary_password() -> str:
    """Facile à dicter : seize caractères sans confusion possible (ni 0/o, ni 1/l/i)."""
    letters = "abcdefghjkmnpqrstuvwxyz23456789"
    return "-".join("".join(secrets.choice(letters) for _ in range(4)) for _ in range(4))


class Attempts:
    """Essais ratés récents, par adresse du visiteur et par compte visé."""

    def __init__(self):
        self._failures: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def blocked(self, key: tuple[str, str]) -> bool:
        limit = time.monotonic() - WINDOW_SECONDS
        with self._lock:
            for known in list(self._failures):
                failures = self._failures[known]
                while failures and failures[0] < limit:
                    failures.popleft()
                if not failures:
                    del self._failures[known]
            return len(self._failures.get(key, ())) >= MAX_FAILURES

    def failed(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._failures[key].append(time.monotonic())

    def succeeded(self, key: tuple[str, str]) -> None:
        with self._lock:
            self._failures.pop(key, None)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_session(store: Store, coach_id: str, stay: bool = True) -> str:
    token = secrets.token_urlsafe(32)
    store.add_session(token_hash(token), coach_id, SESSION_DAYS if stay else SHORT_SESSION_DAYS, stay)
    return token


def new_link(store: Store, coach_id: str, usage: str) -> str | None:
    """Jeton d'un lien envoyé par e-mail, gardé haché. Rien au-delà de trois demandes par heure."""
    token = secrets.token_urlsafe(32)
    return token if store.add_link(token_hash(token), coach_id, usage, LINK_HOURS[usage], LINKS_PER_HOUR) else None


def cookie_name(scheme: str) -> str:
    # « __Host- » : le navigateur refuse que ce cookie soit posé ou lu par un autre sous-domaine.
    return "__Host-evolyvision" if scheme == "https" else "evolyvision"


class Guard:
    """Identifie l'éducateur, et refuse toute l'API sans session avant même de lire le corps de la requête."""

    def __init__(self, app, store: Store):
        self.app, self.store = app, store

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(SECURITY_HEADERS | (HTTPS_ONLY if scope["scheme"] == "https" else {}))
            await send(message)

        path = scope["path"]
        if path.startswith("/api"):
            token = self._token(scope)
            coach = await run_in_threadpool(self.store.session_coach, token_hash(token)) if token else None
            if coach is None and path not in OPEN_PATHS and not path.startswith(SHARED_PATH):
                refusal = translate("Connexion nécessaire.", chosen(Headers(scope=scope).get("accept-language")))
                await JSONResponse({"detail": refusal}, 401)(scope, receive, send_with_headers)
                return
            scope.setdefault("state", {}).update(educateur=coach, jeton=token)
        await self.app(scope, receive, send_with_headers)

    @staticmethod
    def _token(scope) -> str:
        """L'application mobile n'a pas de cookies : son jeton est dans l'en-tête Authorization, prioritaire."""
        headers = Headers(scope=scope)
        scheme, _, token = headers.get("authorization", "").partition(" ")
        if scheme.lower() == "bearer":
            return token.strip()
        try:
            cookies = SimpleCookie(headers.get("cookie", ""))
        except CookieError:
            return ""
        found = cookies.get(cookie_name(scope["scheme"]))
        return found.value if found else ""
