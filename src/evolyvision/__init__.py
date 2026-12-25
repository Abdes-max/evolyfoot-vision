import os

# Lu par OpenCV à son chargement : une image piégée ne doit pas pouvoir remplir la mémoire (téléphones : 108 Mpx au plus).
os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", "120000000")
