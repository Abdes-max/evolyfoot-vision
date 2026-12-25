"""Éducateurs, joueurs et tests de l'application, dans un dossier local : une base SQLite et un dossier par test."""

import json
import shutil
import sqlite3
import uuid
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS joueurs (
    id TEXT PRIMARY KEY, surnom TEXT NOT NULL, categorie TEXT NOT NULL, cree_le TEXT NOT NULL,
    educateur_id TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS tests (
    id TEXT PRIMARY KEY, joueur_id TEXT NOT NULL REFERENCES joueurs(id) ON DELETE CASCADE,
    cree_le TEXT NOT NULL, etape TEXT NOT NULL, erreur TEXT, mesures TEXT, conseil TEXT,
    exercice TEXT NOT NULL DEFAULT 'sprint');
CREATE TABLE IF NOT EXISTS educateurs (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, empreinte TEXT NOT NULL, admin INTEGER NOT NULL, cree_le TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
    jeton TEXT PRIMARY KEY, educateur_id TEXT NOT NULL REFERENCES educateurs(id) ON DELETE CASCADE, expire_le TEXT NOT NULL);
"""
# educateur_id vide : joueur créé sans compte (usage local, ou avant les comptes).
# Étapes d'un test : « plots » (à pointer), « analyse », « termine », « echec ».


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds")


class Store:
    def __init__(self, folder: Path):
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        with closing(self._open()) as db, db:
            db.executescript(SCHEMA)
            if "educateur_id" not in {row["name"] for row in db.execute("PRAGMA table_info(joueurs)")}:
                db.execute("ALTER TABLE joueurs ADD COLUMN educateur_id TEXT NOT NULL DEFAULT ''")
            if "exercice" not in {row["name"] for row in db.execute("PRAGMA table_info(tests)")}:
                db.execute("ALTER TABLE tests ADD COLUMN exercice TEXT NOT NULL DEFAULT 'sprint'")
            db.execute("UPDATE tests SET etape = 'echec', erreur = 'Analyse interrompue : relancer.' WHERE etape = 'analyse'")

    def _open(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.folder / "application.db", timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    def _read(self, query: str, *values) -> list[dict]:
        with closing(self._open()) as db:
            rows = [dict(row) for row in db.execute(query, values)]
        for row in rows:
            for key in ("mesures", "conseil"):
                if row.get(key):
                    row[key] = json.loads(row[key])
        return rows

    def _write(self, query: str, *values) -> int:
        with closing(self._open()) as db, db:
            return db.execute(query, values).rowcount

    def players(self, coach_id: str = "") -> list[dict]:
        return self._read("SELECT * FROM joueurs WHERE educateur_id = ? ORDER BY surnom COLLATE NOCASE", coach_id)

    def player(self, player_id: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM joueurs WHERE id = ?", player_id)), None)

    def add_player(self, name: str, category: str, coach_id: str = "") -> dict:
        player_id = uuid.uuid4().hex
        self._write("INSERT INTO joueurs (id, surnom, categorie, cree_le, educateur_id) VALUES (?, ?, ?, ?, ?)",
                    player_id, name, category, _now(), coach_id)
        return self.player(player_id)

    def delete_player(self, player_id: str) -> None:
        for test in self.tests(player_id):
            self.delete_test(test["id"])
        self._write("DELETE FROM joueurs WHERE id = ?", player_id)

    def tests(self, player_id: str) -> list[dict]:
        """Du plus ancien au plus récent."""
        return self._read("SELECT * FROM tests WHERE joueur_id = ? ORDER BY cree_le, rowid", player_id)

    def test(self, test_id: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM tests WHERE id = ?", test_id)), None)

    def add_test(self, test_id: str, player_id: str) -> dict:
        self._write("INSERT INTO tests (id, joueur_id, cree_le, etape) VALUES (?, ?, ?, 'plots')", test_id, player_id, _now())
        return self.test(test_id)

    def start_analysis(self, test_id: str) -> bool:
        """Faux si le test n'attend pas d'analyse : deux appuis rapides n'en lancent qu'une."""
        return self._write("UPDATE tests SET etape = 'analyse', erreur = NULL WHERE id = ? AND etape IN ('plots', 'echec')",
                           test_id) == 1

    def finish(self, test_id: str, measures: dict, advice: dict | None) -> None:
        self._write("UPDATE tests SET etape = 'termine', mesures = ?, conseil = ? WHERE id = ?",
                    json.dumps(measures), json.dumps(advice) if advice else None, test_id)

    def fail(self, test_id: str, message: str) -> None:
        self._write("UPDATE tests SET etape = 'echec', erreur = ? WHERE id = ?", message, test_id)

    def delete_test(self, test_id: str) -> None:
        self._write("DELETE FROM tests WHERE id = ?", test_id)
        shutil.rmtree(self.test_folder(test_id), ignore_errors=True)

    def test_folder(self, test_id: str) -> Path:
        return self.folder / "tests" / test_id

    def purge_abandoned(self, hours: float = 24) -> None:
        """Une vidéo jamais analysée ne doit pas rester sur la machine."""
        limit = (datetime.now(UTC) - timedelta(hours=hours)).isoformat(timespec="milliseconds")
        for test in self._read("SELECT id FROM tests WHERE etape IN ('plots', 'echec') AND cree_le < ?", limit):
            self.delete_test(test["id"])

    def coaches(self) -> list[dict]:
        return self._read("SELECT e.id, e.email, e.admin, e.cree_le, COUNT(j.id) AS joueurs FROM educateurs e "
                          "LEFT JOIN joueurs j ON j.educateur_id = e.id GROUP BY e.id ORDER BY e.email")

    def coach(self, coach_id: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM educateurs WHERE id = ?", coach_id)), None)

    def coach_by_email(self, email: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM educateurs WHERE email = ?", email)), None)

    def add_first_admin(self, email: str, password_hash: str) -> dict | None:
        """Rien si un compte existe déjà. Les joueurs créés avant les comptes lui reviennent."""
        coach_id = uuid.uuid4().hex
        with closing(self._open()) as db, db:
            created = db.execute("INSERT INTO educateurs SELECT ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM educateurs)",
                                 (coach_id, email, password_hash, _now())).rowcount
            if created:
                db.execute("UPDATE joueurs SET educateur_id = ? WHERE educateur_id = ''", (coach_id,))
        return self.coach(coach_id)

    def add_coach(self, email: str, password_hash: str) -> dict | None:
        """Rien si l'adresse a déjà un compte."""
        coach_id = uuid.uuid4().hex
        self._write("INSERT OR IGNORE INTO educateurs VALUES (?, ?, ?, 0, ?)", coach_id, email, password_hash, _now())
        return self.coach(coach_id)

    def set_password(self, coach_id: str, password_hash: str) -> None:
        """Déconnecte aussi tous les appareils de l'éducateur."""
        with closing(self._open()) as db, db:
            db.execute("UPDATE educateurs SET empreinte = ? WHERE id = ?", (password_hash, coach_id))
            db.execute("DELETE FROM sessions WHERE educateur_id = ?", (coach_id,))

    def delete_coach(self, coach_id: str) -> None:
        # Le compte d'abord : plus aucun joueur ne peut être ajouté pendant le ménage.
        self._write("DELETE FROM educateurs WHERE id = ?", coach_id)
        for player in self.players(coach_id):
            self.delete_player(player["id"])

    def add_session(self, token_hash: str, coach_id: str, days: int) -> None:
        expiry = (datetime.now(UTC) + timedelta(days=days)).isoformat(timespec="milliseconds")
        self._write("DELETE FROM sessions WHERE expire_le < ?", _now())
        self._write("INSERT INTO sessions VALUES (?, ?, ?)", token_hash, coach_id, expiry)

    def session_coach(self, token_hash: str) -> dict | None:
        return next(iter(self._read("SELECT e.* FROM sessions s JOIN educateurs e ON e.id = s.educateur_id "
                                    "WHERE s.jeton = ? AND s.expire_le > ?", token_hash, _now())), None)

    def delete_session(self, token_hash: str) -> None:
        self._write("DELETE FROM sessions WHERE jeton = ?", token_hash)
