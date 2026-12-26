"""Jonglage : la reconnaissance du ballon est simulée, avec des oublis, des erreurs et du bruit ; le compte est réel."""

import numpy as np
import pytest
from synthetic import Juggling

from evolyvision import juggling
from evolyvision.detection import BALL, PERSON
from evolyvision.juggling import BallTrack, count, find_contacts, find_flights, measure_juggling, share_seen, track_ball
from evolyvision.video import VideoError


def fake_detect(scene, times, missed=0.3, wrong=0.3, seed=0):
    """Remplace le modèle : `times` donne l'instant de chaque image demandée."""
    rng, clock = np.random.default_rng(seed), iter(times)

    def detect(image=None, area=None):
        balls, place = [], scene.ball_at(next(clock))
        if place and rng.random() > missed:
            size = 0.21 * 1250 / scene.distance * rng.uniform(0.9, 1.15)
            balls.append([*(scene._point(*place) + rng.normal(0, 3, 2)), size, size, rng.uniform(0.2, 0.95)])
        if rng.random() < wrong:  # chaussette ou tête prise pour le ballon
            balls.append([960 + rng.normal(0, 60), 880 + rng.normal(0, 40), 60, 65, rng.uniform(0.03, 0.5)])
        return {PERSON: np.array([[960, 560, 200, 700, 0.9]]), BALL: np.array(balls).reshape(-1, 5)}
    return detect


def spots(scene, step=0.05, **faults):
    times = np.arange(0, scene.finish, step)
    detect = fake_detect(scene, times, **faults)
    return times, [detect()[BALL] for _ in times]


SCENES = {
    "normal": Juggling(),
    "bas": Juggling(runs=((0.35, 0.3, 0.35, 0.4, 0.3, 0.35, 0.3, 0.4),), rise=0.3, seed=2),
    "haut": Juggling(runs=((0.5, 0.9, 0.5), (0.6, 0.5, 0.9, 0.5)), rise=0.8, seed=3),
    "longue_serie": Juggling(runs=((0.45, 0.5) * 20,), rise=0.4, seed=4),
    "une_par_une": Juggling(runs=((0.5,), (0.5,), (0.45,)), seed=5),
}


@pytest.mark.parametrize("missed", [0.0, 0.3])
@pytest.mark.parametrize("name", SCENES)
def test_touches_and_best_series(name, missed):
    scene = SCENES[name]
    kicks, best = count(find_contacts(find_flights(*spots(scene, missed=missed))))
    print(name, missed, len(kicks), len(scene.touches), best, max(scene.series))
    # Une image sur trois sans ballon : une touche d'écart au plus par dizaine.
    margin = 0 if not missed else 1 + len(scene.touches) // 10
    assert abs(len(kicks) - len(scene.touches)) <= margin
    assert abs(best - max(scene.series)) <= margin


def test_only_the_30_seconds_after_the_first_touch_count():
    scene = Juggling(runs=((0.45, 0.5) * 35,), rise=0.45, seed=6)
    expected = [touch for touch in scene.touches if touch <= scene.touches[0] + 30]
    assert len(expected) < len(scene.touches)
    kicks, best = count(find_contacts(find_flights(*spots(scene, missed=0))))
    assert len(kicks) == pytest.approx(len(expected), abs=1) and best == len(kicks)


def test_without_a_ball_the_video_is_refused():
    with pytest.raises(VideoError, match="Ballon introuvable"):
        find_flights(*spots(Juggling(), missed=1, wrong=0))


def test_full_analysis_of_a_video(tmp_path, monkeypatch):
    scene = Juggling(fps=30)
    times = np.arange(0, scene.finish + 1, juggling.STEP_S)
    monkeypatch.setattr(juggling, "detect", fake_detect(scene, times, missed=0.1))
    result = measure_juggling(track_ball(scene.write(tmp_path / "j.mp4")))
    assert (result.touches, result.serie_max) == (len(scene.touches), max(scene.series))
    assert result.depart_video_s == pytest.approx(scene.touches[0], abs=0.08)
    assert result.statut == "a_verifier" and "trop courte" in result.alertes[0]


def test_the_view_follows_the_player():
    view, image = juggling._View(), np.zeros((1080, 1920, 3), np.uint8)
    assert view.area(image) is None
    for x in np.linspace(500, 1500, 60):
        view.follow(np.array([[x, 600, 200, 500, 0.9], [200, 500, 50, 150, 0.9]]))  # un passant au loin
        left, top, side, _ = view.area(image)
        assert left + 0.2 * side < x < left + 0.8 * side and top >= 0 and top + side <= 1080
    for _ in range(30):
        view.follow(np.empty((0, 5)))
    assert view.area(image) is None


def test_without_a_player_the_video_is_refused(tmp_path, monkeypatch):
    monkeypatch.setattr(juggling, "detect", lambda *_: {PERSON: np.empty((0, 5)), BALL: np.empty((0, 5))})
    with pytest.raises(VideoError, match="Joueur introuvable"):
        track_ball(Juggling(runs=((0.5,),), fps=30).write(tmp_path / "j.mp4"))


@pytest.mark.parametrize("missed, clear", [(0.1, True), (0.5, False)])
def test_a_poorly_seen_ball_is_reported(missed, clear):
    """À une image sur deux sans ballon, le compte est faux : il faut le dire."""
    scene = Juggling(runs=((0.45, 0.5) * 9,), rise=0.4, seed=4)
    times, found = spots(scene, missed=missed)
    flights = find_flights(times, found)
    track = BallTrack(flights, find_contacts(flights), (1080, 1920), 60.0, 60.0, share_seen(times, found, flights))
    assert any("mal vu" in alert for alert in measure_juggling(track).alertes) != clear
