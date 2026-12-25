"""Joueurs et tests de l'application, dans un dossier local : une base SQLite et un dossier par test."""

import json
import shutil
import sqlite3
import uuid
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS joueurs (
    id TEXT PRIMARY KEY, surnom TEXT NOT NULL, categorie TEXT NOT NULL, cree_le TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tests (
    id TEXT PRIMARY KEY, joueur_id TEXT NOT NULL REFERENCES joueurs(id) ON DELETE CASCADE,
    cree_le TEXT NOT NULL, etape TEXT NOT NULL, erreur TEXT, mesures TEXT, conseil TEXT);
"""
# Étapes d'un test : « plots » (à pointer), « analyse », « termine », « echec ».


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds")


class Store:
    def __init__(self, folder: Path):
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        with closing(self._open()) as db, db:
            db.executescript(SCHEMA)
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

    def players(self) -> list[dict]:
        return self._read("SELECT * FROM joueurs ORDER BY surnom COLLATE NOCASE")

    def player(self, player_id: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM joueurs WHERE id = ?", player_id)), None)

    def add_player(self, name: str, category: str) -> dict:
        player_id = uuid.uuid4().hex
        self._write("INSERT INTO joueurs VALUES (?, ?, ?, ?)", player_id, name, category, _now())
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
