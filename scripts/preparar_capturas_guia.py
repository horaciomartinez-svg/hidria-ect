from pathlib import Path
from PIL import Image  # noqa: F401  (se conserva la dependencia para futuros recortes)
cap = Path(__file__).resolve().parents[1] / "docs" / "guia_usuario" / "capturas"
for f in sorted(cap.glob("zoom-*.png")):
    # Capturas completas 1280x800: se copian sin recorte para no mutilar la UI.
    (cap / ("guia-" + f.name[5:])).write_bytes(f.read_bytes())
    print("copied", f.name)
