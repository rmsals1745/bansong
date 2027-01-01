"""링크 서비스가 중국 통신사 인터넷에서 열리는지 재서 data/history.jsonl 에 쌓는다.

  python measure.py          잰 지 20시간 넘은 것부터, 지금 한도만큼 잰다 (한 시간에 한 번 돌리면 하루에 한 바퀴)
  python measure.py --wait   전부 잴 때까지 한도를 기다리며 잰다

측정망 = Globalping(https://globalping.io) 공개 API. 한 번에 중국 통신사 네 곳과 한국 한 곳에서 주소를 연다.
곳마다 결과가 갈리면 회선 하나가 잠깐 끊긴 것일 수 있어 네 곳을 더 잰다.
한국에서도 안 열리면 서비스가 멈췄거나 우리 방법을 거절한 것이라 「모름」으로 둔다. 한국엔 거절 답이라도 오는데 중국엔 답이 전혀 없으면 막힌 것이다.
짧은 주소(1drv.ms, forms.gle)는 열려도 도착지가 막힌 경우가 있어 늘 도착지 주소로 잰다.
잰 것은 주소가 열리는지뿐이다. 파일을 끝까지 받는지는 모른다.
"""
import concurrent.futures as cf
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.request

H = pathlib.Path(__file__).resolve().parent
HISTORY = H / "data/history.jsonl"
API = "https://api.globalping.io/v1"
KST = dt.timezone(dt.timedelta(hours=9))
COST = 5
REFUSED = {403, 451}


def services():
    out = []
    for line in (H / "data/services.txt").read_text(encoding="utf-8").splitlines():
        if line and line[0] != "#":
            i, name, probe_, links, group, does, alias, store = line.split("|")
            cut = lambda s: [x.strip() for x in s.split(",") if x.strip()]
            out.append({"id": i, "name": name, "probe": probe_, "links": cut(links), "group": group, "does": cut(does), "alias": cut(alias), "store": store})
    return out


def call(path, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body else None,
                                 headers={"Content-Type": "application/json", "User-Agent": "reachability-check"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def opened(code):
    return bool(code) and code not in REFUSED


def verdict(probes):
    """지점 기록 → back(반송) | some(곳마다 다름) | ok(도착) | unknown(모름)"""
    cn = [p["ok"] for p in probes if p["country"] == "CN"]
    kr = [p["ok"] for p in probes if p["country"] == "KR"]
    # 한국에는 거절 답(403)이라도 왔는데 중국에서는 답이 하나도 안 왔으면, 서비스가 거절한 것이 아니라 가는 길이 막힌 것이다
    cut_off = any(p.get("code") for p in probes if p["country"] == "KR") and not any(p.get("code") for p in probes if p["country"] == "CN")
    if len(cn) < 3 or not (any(kr) or cut_off):
        return "unknown"
    share = sum(cn) / len(cn)
    return "ok" if share >= .85 else "back" if share <= .25 else "some"


def probe(host):
    mid = call("/measurements", {"type": "http", "target": host,
                                 "locations": [{"country": "CN", "limit": 4, "tags": ["eyeball-network"]}, {"country": "KR", "limit": 1, "tags": ["eyeball-network"]}],
                                 "measurementOptions": {"protocol": "HTTPS", "request": {"method": "HEAD", "path": "/"}}})["id"]
    for _ in range(25):
        time.sleep(1.5)
        d = call(f"/measurements/{mid}")
        if d["status"] != "in-progress":
            break
    return [{"country": r["probe"]["country"], "city": r["probe"]["city"], "lat": r["probe"]["latitude"], "lng": r["probe"]["longitude"],
             "network": r["probe"]["network"], "code": r["result"].get("statusCode"), "ok": opened(r["result"].get("statusCode"))} for r in d["results"]]


def history():
    return [json.loads(x) for x in HISTORY.read_text(encoding="utf-8").splitlines() if x.strip()] if HISTORY.is_file() else []


def latest(rows):
    """서비스마다 마지막 기록. 못 알아낸 기록이 알아낸 기록을 덮지 않는다."""
    out = {}
    for r in rows:
        if verdict(r["probes"]) != "unknown" or r["id"] not in out:
            out[r["id"]] = r
    return out


def hours(row):
    return (dt.datetime.now(KST) - dt.datetime.fromisoformat(row["at"])).total_seconds() / 3600 if row else 1e9


def unclear(row):
    """갈렸거나 모르는데 한 번밖에 안 잰 기록"""
    return row and len(row["probes"]) <= 5 and verdict(row["probes"]) in ("some", "unknown")


def one(s, before=None):
    for _ in range(2):
        try:
            row = {"at": dt.datetime.now(KST).isoformat(timespec="seconds"), "id": s["id"], "host": s["probe"], "probes": (before or []) + probe(s["probe"])}
            if unclear(row):
                row["probes"] += probe(s["probe"])
            return row
        except Exception as e:  # 한 곳이 실패해도 나머지는 잰다
            err = repr(e)[:120]
            time.sleep(3)
    print("못 잼", s["id"], err, flush=True)


def main(wait=False):
    tried = set()
    while True:
        last = latest(history())
        todo = sorted((s for s in services() if (hours(last.get(s["id"])) > 20 or unclear(last.get(s["id"]))) and s["id"] not in tried), key=lambda s: -hours(last.get(s["id"])))
        if not todo:
            return
        q = call("/limits")["rateLimit"]["measurements"]["create"]
        batch = todo[:max(0, q["remaining"] - 120) // COST]  # 120 = 다시 재는 몫과, 같은 인터넷에서 「지금 중국에서 열어 보기」를 누를 몫
        if not batch:
            print(f"한도가 모자란다. {q['reset']}초 뒤 풀림", flush=True)
            if not wait:
                return
            time.sleep(q["reset"] + 6)
            continue
        with cf.ThreadPoolExecutor(5) as ex:
            rows = [r for r in ex.map(lambda s: one(s, last[s["id"]]["probes"] if unclear(last.get(s["id"])) and hours(last[s["id"]]) < 20 else None), batch) if r]
        tried |= {s["id"] for s in batch}
        with HISTORY.open("a", encoding="utf-8", newline="\n") as f:
            f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)
        for r in rows:
            print(r["id"], verdict(r["probes"]), [p["code"] for p in r["probes"]], flush=True)
        if not wait:
            return


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main("--wait" in sys.argv)
