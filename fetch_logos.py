"""앱스토어에 올라온 진짜 로고(없으면 그 서비스가 쓰는 아이콘)를 data/logos/ 에 받는다. 없는 것만 받는다(pip install pillow). 받은 이름은 data/logos/from.json 에 남긴다."""
import io
import json
import pathlib
import time
import urllib.parse
import urllib.request

from PIL import Image

from measure import services

H = pathlib.Path(__file__).resolve().parent


def main():
    log = H / "data/logos/from.json"
    got = json.loads(log.read_text(encoding="utf-8")) if log.is_file() else {}
    for s in services():
        f = H / f"data/logos/{s['id']}.webp"
        if not s["store"] or f.is_file():
            continue
        if s["store"].startswith("https://"):
            req = urllib.request.Request(s["store"], headers={"User-Agent": "Mozilla/5.0"})
            try:
                raw = urllib.request.urlopen(req, timeout=40).read()
            except OSError as e:  # 아이콘을 안 내주는 곳은 이름 첫 글자로 둔다
                print("아이콘 못 받음", s["name"], e, flush=True)
                continue
            im = Image.open(io.BytesIO(raw)).convert("RGBA").resize((160, 160), Image.LANCZOS)
            flat = Image.new("RGB", im.size, "white")
            flat.paste(im, (0, 0), im)
            flat.save(f, quality=88)
            got[s["id"]] = [s["name"], s["store"], ""]
            continue
        r = []
        for land in ("kr", "us", "cn"):
            r = json.load(urllib.request.urlopen("https://itunes.apple.com/search?" + urllib.parse.urlencode({"term": s["store"], "country": land, "entity": "software", "limit": 1}), timeout=40))["results"]
            time.sleep(1)
            if r:
                break
        if r:
            Image.open(io.BytesIO(urllib.request.urlopen(r[0]["artworkUrl512"], timeout=40).read())).convert("RGB").resize((160, 160), Image.LANCZOS).save(f, quality=88)
            got[s["id"]] = [s["name"], r[0]["trackName"], r[0]["sellerName"]]
    log.write_text(json.dumps(got, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
