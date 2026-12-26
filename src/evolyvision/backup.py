"""Copie de chaque nuit, gardée 14 jours dans `sauvegardes/`, sur le même disque : elle protège d'une erreur, pas de la
perte du serveur. Une copie contient la base, les photos de profil et les vidéos annotées. Jamais les vidéos d'origine,
qui doivent disparaître, ni les sessions et liens envoyés par e-mail."""

import fcntl
import os
import shutil
import sqlite3
import sys
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

HOUR_UTC, KEEP_DAYS, LATE_DAYS = 2, 14, 2
NAME = "%Y-%m-%dT%H-%M-%SZ"


def _folder(data: Path) -> Path:
    return data / "sauvegardes"


def _date(name: str) -> datetime | None:
    try:
        return datetime.strptime(name, NAME).replace(tzinfo=UTC)
    except ValueError:
        return None


def backups(data: Path) -> list[Path]:
    """De la plus ancienne à la plus récente. Une copie interrompue n'a pas de nom valable : elle n'y est pas."""
    return sorted(place for place in _folder(data).glob("*") if _date(place.name))


def last_backup(data: Path) -> datetime | None:
    done = backups(data)
    return _date(done[-1].name) if done else None


def is_due(data: Path, now: datetime | None = None) -> bool:
    """Vrai si rien n'a été copié depuis le dernier passage de l'heure prévue, même si le serveur était alors arrêté."""
    now = now or datetime.now(UTC)
    planned = now.replace(hour=HOUR_UTC, minute=0, second=0, microsecond=0)
    if planned > now:
        planned -= timedelta(days=1)
    last = last_backup(data)
    return last is None or last < planned


def _check(database: Path) -> None:
    try:
        with closing(sqlite3.connect(database)) as db:
            sound = [row[0] for row in db.execute("PRAGMA integrity_check")] == ["ok"]
    except sqlite3.Error:
        sound = False
    if not sound:
        raise OSError(f"base illisible : {database}")


def _link(source: Path, target: Path) -> bool:
    """Second nom du même fichier, sans place en plus : photos et vidéos sont remplacées, jamais modifiées sur place."""
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(source, target)
    except FileNotFoundError:  # aucun fichier, ou supprimé pendant la copie
        return False
    return True


def make_backup(data: Path, now: datetime | None = None) -> Path:
    now = now or datetime.now(UTC)
    draft = _folder(data) / "en-cours"
    shutil.rmtree(draft, ignore_errors=True)
    draft.mkdir(parents=True)
    with closing(sqlite3.connect(data / "application.db", timeout=10)) as source, \
            closing(sqlite3.connect(draft / "application.db")) as copy:
        source.backup(copy)
        with copy:
            copy.execute("DELETE FROM sessions")
            copy.execute("DELETE FROM liens")
        tests = [row[0] for row in copy.execute("SELECT id FROM tests")]
        coaches = [row[0] for row in copy.execute("SELECT id FROM educateurs")]
    _check(draft / "application.db")
    for name in [f"tests/{test}/annotee.mp4" for test in tests] + [f"photos/{coach}.jpg" for coach in coaches]:
        _link(data / name, draft / name)
    place = _folder(data) / now.strftime(NAME)
    draft.rename(place)
    return place


def prune(data: Path, now: datetime | None = None) -> None:
    """La plus récente reste toujours, même trop vieille."""
    limit = (now or datetime.now(UTC)) - timedelta(days=KEEP_DAYS)
    for place in backups(data)[:-1]:
        if _date(place.name) < limit:
            shutil.rmtree(place)
    for file in _folder(data).glob("abimee-*.db"):  # laissées par une restauration
        if (made := _date(file.stem.removeprefix("abimee-"))) and made < limit:
            file.unlink()


def lock(data: Path, alone: bool = False):
    """Le serveur tient ce verrou ; une restauration le veut pour elle seule. À garder jusqu'à la fin du programme."""
    file = open(data / ".verrou", "w")
    try:
        fcntl.flock(file, (fcntl.LOCK_EX if alone else fcntl.LOCK_SH) | fcntl.LOCK_NB)
    except BlockingIOError:
        file.close()
        raise OSError("les données sont en cours d'utilisation : arrêter l'application avant de restaurer") from None
    return file


def restore(data: Path, name: str) -> Path:
    """Remet une copie à la place des données. L'état actuel est d'abord copié : il se restaure de la même façon."""
    chosen = _folder(data) / name
    if chosen not in backups(data):
        raise OSError(f"sauvegarde inconnue : {name}")
    _check(chosen / "application.db")
    with lock(data, alone=True):
        try:
            before = make_backup(data)
        except (OSError, sqlite3.Error) as error:  # base abîmée : c'est justement pour ça qu'on restaure
            print(f"L'état actuel n'a pas pu être copié ({error}).", file=sys.stderr)
            before = _folder(data) / f"abimee-{datetime.now(UTC).strftime(NAME)}.db"
            if (data / "application.db").exists():
                shutil.copy2(data / "application.db", before)
        draft = data / "application.db.restauree"
        shutil.copyfile(chosen / "application.db", draft)
        for suffix in ("-journal", "-wal", "-shm"):  # restes de l'ancienne base : ils abîmeraient la nouvelle
            (data / f"application.db{suffix}").unlink(missing_ok=True)
        draft.replace(data / "application.db")
        shutil.rmtree(data / "photos", ignore_errors=True)
        for file in [*chosen.glob("tests/*/annotee.mp4"), *chosen.glob("photos/*.jpg")]:
            target = data / file.relative_to(chosen)
            target.unlink(missing_ok=True)
            _link(file, target)
    return before
