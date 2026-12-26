"""Les tests lancés avec `-n 2` (pyproject.toml) ne prennent vraiment que deux processeurs, encodage vidéo compris."""

import os

for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(name, "1")

import cv2  # noqa: E402  après les réglages, lus au chargement

cv2.setNumThreads(1)
if os.environ.get("PYTEST_XDIST_WORKER_COUNT") == "2" and hasattr(os, "sched_setaffinity"):
    os.sched_setaffinity(0, sorted(os.sched_getaffinity(0))[:2])
