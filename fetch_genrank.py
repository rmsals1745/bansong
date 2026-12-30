"""GenRank.com API 에서 링크 서비스와 닿는 질문의 이번 주 답변을 읽어 data/genrank.json 을 만든다. 한 주에 한 번.

  GENRANK_API_KEY=grk_... python fetch_genrank.py

열쇠는 환경 변수나 ~/.secrets/genrank.key 에서만 읽는다. 답변 원문은 저장하지 않고,
답변마다 어떤 서비스를 말했는지와 중국에서 막힌다고 알렸는지만 남긴다. 새 주 측정이 없으면 아무것도 안 바꾼다.
"""
import json
import os
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

from measure import services

H = pathlib.Path(__file__).resolve().parent
API = "https://www.genrank.com/api/v2"
# 질문 → 그 질문으로 대신할 서비스를 고르는 갈래(빈칸이면 세기만 한다)
QUESTIONS = {"productivity-storage-best-general": "사진", "cloud-storage-file-sharing-services-ko": "파일", "productivity-storage-best-general-2": "큰 파일",
             "video-conferencing-tools-ko": "회의", "social-video-best-general": "", "office-suites-team-collaboration-ko": "문서", "productivity-todo-best-general-2": "일정",
             "social-messaging-best-general": "연락", "lifestyle-navigation-best-general-3": "지도", "development-best-general": "코드",
             "productivity-esign-best-general-3": "서명", "productivity-best-general-3": "함께 일하기", "cloud-storage-services-businesses-ko": ""}
BLOCK = r"(?:차단|막혀|막힌|막힐|막히|안 열|열리지|접속이|접속할 수|제한|안 되|사용할 수 없|쓸 수 없|사용이 어렵|쓰기 어렵)"
WARN = re.compile(rf"중국[^.\n]{{0,60}}{BLOCK}|{BLOCK}[^.\n]{{0,60}}중국")

RULE = "2:" + WARN.pattern  # 읽는 법이 바뀌면 같은 주라도 다시 읽는다


def key():
    f = pathlib.Path.home() / ".secrets/genrank.key"
    k = os.environ.get("GENRANK_API_KEY") or (f.read_text(encoding="utf-8").strip() if f.is_file() else "")
    if not k:
        raise SystemExit("GENRANK_API_KEY 가 없다")
    return k


def get(path, **q):
    req = urllib.request.Request(f"{API}{path}?" + urllib.parse.urlencode({"language": "ko", **q}), headers={"Authorization": "Bearer " + key(), "User-Agent": "reachability-check"})
    for wait in (5, 20, 60, None):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def read(responses, S, model=lambda i: i):
    """답변 묶음 → 답변마다 {우리가 재는 서비스, 그 밖의 이름, 중국을 말했나, 막힌다고 알렸나}"""
    known, out = {a for s in S for a in s["alias"]}, []
    for r in responses:
        if r["status"] == "ok":
            names, text = list(dict.fromkeys(e["name"] for e in r["entities"])), r["response_text"] or ""
            out.append({"by": model(r.get("model_id", "")), "ids": [s["id"] for s in S if set(s["alias"]) & set(names)], "other": [n for n in names if n not in known],
                        "china": "중국" in text, "warn": bool(WARN.search(text))})
    return out


def main():
    f, S = H / "data/genrank.json", services()
    week = next(r["week_start"] for r in get("/runs")["runs"] if r["status"] == "completed" and r["scope"] == "national")
    old = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}
    if (old.get("week"), old.get("rule")) == (week, RULE):
        print("새 주 측정이 아직 없다", week)
        return
    qs = {}
    for slug, group in QUESTIONS.items():
        d = get(f"/questions/{slug}/results", week=week)
        qs[slug] = {"text": d["question"]["text"], "url": f"https://www.genrank.com/ko-kr/q/{slug}", "group": group, "answers": read(d["responses"], S, {m["model_id"]: m["name"] for m in d["models"]}.get)}
        time.sleep(2.5)
    f.write_text(json.dumps({"how": "api", "week": week, "rule": RULE, "questions": qs}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(week, "질문", len(qs), "답변", sum(len(q["answers"]) for q in qs.values()))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
