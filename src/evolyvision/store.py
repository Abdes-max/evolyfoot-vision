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
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, empreinte TEXT NOT NULL, admin INTEGER NOT NULL, cree_le TEXT NOT NULL,
    confirme INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (
    jeton TEXT PRIMARY KEY, educateur_id TEXT NOT NULL REFERENCES educateurs(id) ON DELETE CASCADE, expire_le TEXT NOT NULL,
    rester INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS liens (
    jeton TEXT PRIMARY KEY, educateur_id TEXT NOT NULL REFERENCES educateurs(id) ON DELETE CASCADE,
    usage TEXT NOT NULL, cree_le TEXT NOT NULL, expire_le TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS equipes (
    id TEXT PRIMARY KEY, educateur_id TEXT NOT NULL, nom TEXT NOT NULL, categorie TEXT NOT NULL, cree_le TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS acces (
    empreinte TEXT PRIMARY KEY, educateur_id TEXT NOT NULL REFERENCES educateurs(id) ON DELETE CASCADE,
    source TEXT NOT NULL, cree_le TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
"""
# Colonnes ajoutées après la première mise en ligne : table, colonne, définition.
ADDED = (("joueurs", "educateur_id", "TEXT NOT NULL DEFAULT ''"), ("tests", "exercice", "TEXT NOT NULL DEFAULT 'sprint'"),
         ("tests", "valide", "INTEGER NOT NULL DEFAULT 0"),
         ("joueurs", "equipe_id", "TEXT NOT NULL DEFAULT ''"), ("educateurs", "inscrit", "INTEGER NOT NULL DEFAULT 0"),
         ("educateurs", "confirme", "INTEGER NOT NULL DEFAULT 0"), ("sessions", "rester", "INTEGER NOT NULL DEFAULT 1"),
         *(("joueurs", column, "TEXT NOT NULL DEFAULT ''") for column in ("prenom", "nom", "poste", "numero", "pied", "source")),
         ("equipes", "source", "TEXT NOT NULL DEFAULT ''"))
# educateur_id vide : joueur créé sans compte (usage local, ou avant les comptes).
# equipe_id vide : joueur sans équipe. inscrit : compte créé par l'éducateur lui-même, avec le code d'invitation.
# prenom à pied : seulement pour un joueur importé. source : identifiant EvolyFoot, qui évite les doublons d'un import à l'autre.
# acces : clé donnée à EvolyFoot Coach pour lire les notes de l'équipe « source », gardée hachée.
# Étapes d'un test : « plots » (à pointer), « analyse », « termine », « echec ».


def _now(hours: float = 0) -> str:
    return (datetime.now(UTC) + timedelta(hours=hours)).isoformat(timespec="milliseconds")


class Store:
    def __init__(self, folder: Path):
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        with closing(self._open()) as db, db:
            db.executescript(SCHEMA)
            for table, column, definition in ADDED:
                if column not in {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}:
                    db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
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

    def add_player(self, name: str, category: str, coach_id: str = "", team_id: str = "") -> dict:
        player_id = uuid.uuid4().hex
        self._write("INSERT INTO joueurs (id, surnom, categorie, cree_le, educateur_id, equipe_id) VALUES (?, ?, ?, ?, ?, ?)",
                    player_id, name, category, _now(), coach_id, team_id)
        return self.player(player_id)

    def teams(self, coach_id: str = "") -> list[dict]:
        return self._read("SELECT id, nom, categorie FROM equipes WHERE educateur_id = ? ORDER BY nom COLLATE NOCASE", coach_id)

    def save_team(self, team_id: str, coach_id: str, name: str, category: str, player_ids: list[str]) -> None:
        """Crée ou remplace l'équipe. `player_ids` : tout son effectif ; les joueurs d'un autre éducateur sont ignorés."""
        with closing(self._open()) as db, db:
            db.execute("INSERT INTO equipes (id, educateur_id, nom, categorie, cree_le) VALUES (?, ?, ?, ?, ?) "
                       "ON CONFLICT (id) DO UPDATE SET nom = excluded.nom, categorie = excluded.categorie",
                       (team_id, coach_id, name, category, _now()))
            db.execute("UPDATE joueurs SET equipe_id = '' WHERE equipe_id = ?", (team_id,))
            db.executemany("UPDATE joueurs SET equipe_id = ? WHERE id = ? AND educateur_id = ?",
                           [(team_id, player_id, coach_id) for player_id in player_ids])

    def import_team(self, coach_id: str, team: dict, players: list[dict]) -> dict:
        """Équipe et joueurs venus d'EvolyFoot. Un nouvel import met à jour, sans jamais effacer un joueur ni ses tests.

        Un joueur déjà créé à la main est repris, avec ses tests, si un seul porte ce prénom ou ce nom complet.
        """
        with closing(self._open()) as db, db:
            def one(query: str, *values) -> str | None:
                rows = db.execute(query, values).fetchall()
                return rows[0]["id"] if len(rows) == 1 else None

            team_id = one("SELECT id FROM equipes WHERE educateur_id = ? AND source = ?", coach_id, team["source"])
            if not team_id:
                rows = db.execute("SELECT id, nom FROM equipes WHERE educateur_id = ? AND source = ''", (coach_id,))
                same = [row["id"] for row in rows if row["nom"].casefold() == team["nom"].casefold()]
                team_id = same[0] if len(same) == 1 else uuid.uuid4().hex
            db.execute("INSERT INTO equipes (id, educateur_id, nom, categorie, cree_le, source) VALUES (?, ?, ?, ?, ?, ?) "
                       "ON CONFLICT (id) DO UPDATE SET nom = excluded.nom, categorie = excluded.categorie, "
                       "source = excluded.source", (team_id, coach_id, team["nom"], team["categorie"], _now(), team["source"]))
            manual: dict[str, list[str]] = {}
            for row in db.execute("SELECT id, surnom FROM joueurs WHERE educateur_id = ? AND source = ''", (coach_id,)):
                manual.setdefault(row["surnom"].casefold(), []).append(row["id"])
            first_names = [player["prenom"].casefold() for player in players]
            full_names = [player["surnom"].casefold() for player in players]
            added = 0
            for player in players:
                known = one("SELECT id FROM joueurs WHERE educateur_id = ? AND source = ?", coach_id, player["source"])
                for name, others in ((player["surnom"], full_names), (player["prenom"], first_names)):
                    same = manual.get(name.casefold(), [])
                    if not known and len(same) == 1 and others.count(name.casefold()) == 1:
                        known = same.pop()
                if not known:
                    added += 1
                values = player | {"id": known or uuid.uuid4().hex, "categorie": team["categorie"], "cree_le": _now(),
                                   "educateur_id": coach_id, "equipe_id": team_id}
                changes = ", ".join(f"{key} = excluded.{key}" for key in values if key not in ("id", "cree_le", "educateur_id"))
                db.execute(f"INSERT INTO joueurs ({', '.join(values)}) VALUES ({', '.join('?' * len(values))}) "
                           f"ON CONFLICT (id) DO UPDATE SET {changes}", tuple(values.values()))
        return {"id": team_id, "ajoutes": added, "mis_a_jour": len(players) - added}

    def allow_reading(self, token_hash: str, coach_id: str, source: str) -> None:
        """EvolyFoot Coach peut lire les notes de cette équipe. Remplace la clé d'un import précédent."""
        with closing(self._open()) as db, db:
            db.execute("DELETE FROM acces WHERE educateur_id = ? AND source = ?", (coach_id, source))
            db.execute("INSERT INTO acces VALUES (?, ?, ?, ?)", (token_hash, coach_id, source, _now()))

    def shared_player(self, token_hash: str, source: str) -> dict | None:
        """Joueur d'une équipe dont cette clé ouvre les notes, par son identifiant EvolyFoot."""
        return next(iter(self._read(
            "SELECT j.* FROM acces a JOIN equipes e ON e.educateur_id = a.educateur_id AND e.source = a.source "
            "JOIN joueurs j ON j.equipe_id = e.id WHERE a.empreinte = ? AND j.source = ?", token_hash, source)), None)

    def may_read(self, token_hash: str) -> bool:
        return bool(self._read("SELECT 1 FROM acces WHERE empreinte = ?", token_hash))

    def delete_team(self, team_id: str, with_players: bool = False) -> None:
        """Ses joueurs restent, sans équipe, sauf `with_players` : eux, leurs tests et leurs vidéos sont effacés.
        EvolyFoot Coach ne peut plus lire leurs notes."""
        if with_players:
            for player in self._read("SELECT id FROM joueurs WHERE equipe_id = ?", team_id):
                self.delete_player(player["id"])
        with closing(self._open()) as db, db:
            db.execute("DELETE FROM acces WHERE (educateur_id, source) IN "
                       "(SELECT educateur_id, source FROM equipes WHERE id = ?)", (team_id,))
            db.execute("UPDATE joueurs SET equipe_id = '' WHERE equipe_id = ?", (team_id,))
            db.execute("DELETE FROM equipes WHERE id = ?", (team_id,))

    def invitation(self) -> str | None:
        """Code à donner aux éducateurs pour créer leur compte. Rien : les inscriptions sont fermées."""
        return next((row["valeur"] for row in self._read("SELECT valeur FROM reglages WHERE cle = 'invitation'")), None)

    def set_invitation(self, code: str | None) -> None:
        self._write("DELETE FROM reglages WHERE cle = 'invitation'")
        if code:
            self._write("INSERT INTO reglages VALUES ('invitation', ?)", code)

    def delete_player(self, player_id: str) -> None:
        for test in self.tests(player_id):
            self.delete_test(test["id"])
        self._write("DELETE FROM joueurs WHERE id = ?", player_id)

    def tests(self, player_id: str) -> list[dict]:
        """Du plus ancien au plus récent."""
        return self._read("SELECT * FROM tests WHERE joueur_id = ? ORDER BY cree_le, rowid", player_id)

    def test(self, test_id: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM tests WHERE id = ?", test_id)), None)

    def add_test(self, test_id: str, player_id: str, exercise: str = "sprint") -> dict:
        self._write("INSERT INTO tests (id, joueur_id, cree_le, etape, exercice) VALUES (?, ?, ?, 'plots', ?)",
                    test_id, player_id, _now(), exercise)
        return self.test(test_id)

    def start_analysis(self, test_id: str) -> bool:
        """Faux si le test n'attend pas d'analyse : deux appuis rapides n'en lancent qu'une."""
        return self._write("UPDATE tests SET etape = 'analyse', erreur = NULL WHERE id = ? AND etape IN ('plots', 'echec')",
                           test_id) == 1

    def finish(self, test_id: str, measures: dict, advice: dict | None) -> None:
        self._write("UPDATE tests SET etape = 'termine', mesures = ?, conseil = ? WHERE id = ?",
                    json.dumps(measures), json.dumps(advice) if advice else None, test_id)

    def validate(self, test_id: str, valid: bool, advice: dict | None) -> None:
        """L'éducateur a contrôlé la vidéo annotée d'un test « à vérifier », ou revient sur sa décision."""
        self._write("UPDATE tests SET valide = ?, conseil = ? WHERE id = ?",
                    int(valid), json.dumps(advice) if advice else None, test_id)

    def fail(self, test_id: str, message: str) -> None:
        self._write("UPDATE tests SET etape = 'echec', erreur = ? WHERE id = ?", message, test_id)

    def ask_cones(self, test_id: str) -> None:
        """Plots non reconnus : l'éducateur les place à la main."""
        self._write("UPDATE tests SET etape = 'plots' WHERE id = ?", test_id)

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

    def analyses(self, coach_id: str = "") -> list[str]:
        """Tests de l'éducateur en cours d'analyse."""
        return [row["id"] for row in self._read("SELECT t.id FROM tests t JOIN joueurs j ON j.id = t.joueur_id "
                                                "WHERE t.etape = 'analyse' AND j.educateur_id = ?", coach_id)]

    def purge_unrendered(self) -> None:
        """Au démarrage : une vidéo d'origine dont l'annotation a été interrompue ne doit pas rester sur la machine."""
        for test in self._read("SELECT id FROM tests WHERE etape = 'termine'"):
            for name in ("video", "annotee.tmp.mp4"):
                (self.test_folder(test["id"]) / name).unlink(missing_ok=True)

    def purge_orphans(self) -> None:
        """Au démarrage : un envoi coupé par un arrêt du serveur laisse une vidéo sans test."""
        known = {test["id"] for test in self._read("SELECT id FROM tests")}
        for place in (self.folder / "tests").glob("*"):
            if place.name not in known:
                shutil.rmtree(place, ignore_errors=True)

    def coaches(self) -> list[dict]:
        return self._read("SELECT e.id, e.email, e.admin, e.confirme, e.cree_le, COUNT(j.id) AS joueurs FROM educateurs e "
                          "LEFT JOIN joueurs j ON j.educateur_id = e.id GROUP BY e.id ORDER BY e.email")

    def coach(self, coach_id: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM educateurs WHERE id = ?", coach_id)), None)

    def coach_by_email(self, email: str) -> dict | None:
        return next(iter(self._read("SELECT * FROM educateurs WHERE email = ?", email)), None)

    def add_first_admin(self, email: str, password_hash: str) -> dict | None:
        """Rien si un compte existe déjà. Les joueurs créés avant les comptes lui reviennent."""
        coach_id = uuid.uuid4().hex
        with closing(self._open()) as db, db:
            created = db.execute("INSERT INTO educateurs (id, email, empreinte, admin, cree_le) "
                                 "SELECT ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM educateurs)",
                                 (coach_id, email, password_hash, _now())).rowcount
            if created:
                db.execute("UPDATE joueurs SET educateur_id = ? WHERE educateur_id = ''", (coach_id,))
                db.execute("UPDATE equipes SET educateur_id = ? WHERE educateur_id = ''", (coach_id,))
        return self.coach(coach_id)

    def add_coach(self, email: str, password_hash: str) -> dict | None:
        """Rien si l'adresse a déjà un compte."""
        coach_id = uuid.uuid4().hex
        self._write("INSERT OR IGNORE INTO educateurs (id, email, empreinte, admin, cree_le) VALUES (?, ?, ?, 0, ?)",
                    coach_id, email, password_hash, _now())
        return self.coach(coach_id)

    def sign_up(self, email: str, password_hash: str) -> dict | None:
        """Compte créé par l'éducateur lui-même. Rien si l'adresse a déjà un compte."""
        coach = self.add_coach(email, password_hash)
        if coach:
            self._write("UPDATE educateurs SET inscrit = 1 WHERE id = ?", coach["id"])
        return coach and self.coach(coach["id"])

    def recent_sign_ups(self, hours: float = 24) -> int:
        return self._read("SELECT COUNT(*) AS n FROM educateurs WHERE inscrit = 1 AND cree_le > ?", _now(-hours))[0]["n"]

    def purge_unconfirmed(self, days: float = 7) -> None:
        """Adresse jamais confirmée : ce compte n'a rien pu enregistrer, et l'adresse peut appartenir à quelqu'un d'autre."""
        for coach in self._read("SELECT id FROM educateurs WHERE inscrit = 1 AND confirme = 0 AND cree_le < ?", _now(-24 * days)):
            self.delete_coach(coach["id"])

    def set_password(self, coach_id: str, password_hash: str) -> None:
        """Déconnecte aussi tous les appareils de l'éducateur, et annule les liens de mot de passe déjà envoyés."""
        with closing(self._open()) as db, db:
            db.execute("UPDATE educateurs SET empreinte = ? WHERE id = ?", (password_hash, coach_id))
            db.execute("DELETE FROM sessions WHERE educateur_id = ?", (coach_id,))
            db.execute("DELETE FROM liens WHERE educateur_id = ? AND usage = 'mot_de_passe'", (coach_id,))

    def confirm_email(self, coach_id: str) -> None:
        self._write("UPDATE educateurs SET confirme = 1 WHERE id = ?", coach_id)

    def add_link(self, token_hash: str, coach_id: str, usage: str, hours: float, per_hour: int) -> bool:
        """Faux quand trop de liens viennent d'être demandés : aucun n'est alors créé."""
        with closing(self._open()) as db, db:
            db.execute("DELETE FROM liens WHERE expire_le < ? AND cree_le < ?", (_now(), _now(-1)))
            added = db.execute("INSERT INTO liens SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM liens "
                               "WHERE educateur_id = ? AND usage = ? AND cree_le > ?) < ?",
                               (token_hash, coach_id, usage, _now(), _now(hours), coach_id, usage, _now(-1), per_hour))
        return added.rowcount == 1

    def use_link(self, token_hash: str, usage: str) -> dict | None:
        """L'éducateur du lien, une seule fois : le lien est consommé."""
        with closing(self._open()) as db, db:
            row = db.execute("DELETE FROM liens WHERE jeton = ? AND usage = ? AND expire_le > ? RETURNING educateur_id",
                             (token_hash, usage, _now())).fetchone()
        return self.coach(row["educateur_id"]) if row else None

    def photo(self, coach_id: str) -> Path:
        """Photo de profil, facultative : le fichier peut ne pas exister."""
        return self.folder / "photos" / f"{coach_id}.jpg"

    def delete_coach(self, coach_id: str) -> None:
        # Le compte d'abord : plus aucun joueur ne peut être ajouté pendant le ménage.
        self._write("DELETE FROM educateurs WHERE id = ?", coach_id)
        self.photo(coach_id).unlink(missing_ok=True)
        self._write("DELETE FROM equipes WHERE educateur_id = ?", coach_id)
        for player in self.players(coach_id):
            self.delete_player(player["id"])

    def add_session(self, token_hash: str, coach_id: str, days: int, stay: bool = True) -> None:
        self._write("DELETE FROM sessions WHERE expire_le < ?", _now())
        self._write("INSERT INTO sessions (jeton, educateur_id, expire_le, rester) VALUES (?, ?, ?, ?)",
                    token_hash, coach_id, _now(24 * days), int(stay))

    def session_coach(self, token_hash: str) -> dict | None:
        return next(iter(self._read("SELECT e.*, s.rester FROM sessions s JOIN educateurs e ON e.id = s.educateur_id "
                                    "WHERE s.jeton = ? AND s.expire_le > ?", token_hash, _now())), None)

    def delete_session(self, token_hash: str) -> None:
        self._write("DELETE FROM sessions WHERE jeton = ?", token_hash)
