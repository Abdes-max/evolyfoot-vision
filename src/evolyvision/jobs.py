"""File d'attente du serveur : une tâche à la fois, car une analyse occupe déjà plusieurs cœurs."""

import itertools
import logging
import threading
from queue import PriorityQueue

MEASURE, RENDER = 0, 1  # les mesures de tout le groupe passent avant les vidéos annotées
log = logging.getLogger(__name__)


class Jobs:
    def __init__(self):
        self._queue, self._order, self._lock, self._thread = PriorityQueue(), itertools.count(), threading.Lock(), None

    def submit(self, priority: int, task, *values) -> None:
        """À priorité égale, dans l'ordre d'arrivée. La tâche en cours n'est jamais interrompue."""
        self._queue.put((priority, next(self._order), task, values))
        with self._lock:
            if self._thread is None:
                self._thread = threading.Thread(target=self._run, name="analyses", daemon=True)
                self._thread.start()

    def _run(self) -> None:
        while True:
            _, _, task, values = self._queue.get()
            try:
                task(*values)
            except Exception:
                log.exception("Tâche en échec")
            del task, values  # une analyse retient les positions du joueur
            self._queue.task_done()

    def wait(self) -> None:
        """Attend la fin de tout ce qui est confié."""
        self._queue.join()
