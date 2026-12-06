from pathlib import Path
from PIL import Image
cap = Path(__file__).resolve().parents[1] / "docs" / "guia_usuario" / "capturas"
for f in sorted(cap.glob("zoom-*.png")):
    if f.name == "zoom-00-login.png":
        box = (600, 120, 1280, 800)
    else:
        box = (385, 150, 1280, 800)
    Image.open(f).crop(box).save(cap / ("guia-" + f.name[5:]))
    print("cropped", f.name)
