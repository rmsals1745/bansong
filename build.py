"""data/ 의 기록과 template.html 로 dist/ 에 화면을 굽는다. 첫 HTML 에 결과 글이 모두 들어간다.

  python build.py                         내 컴퓨터에서 열어 볼 판
  SITE=https://주소/ python build.py       공개할 판(검색엔진용 주소, sitemap 포함)
주소: / 메시지 검사 · /s/<서비스>/ 서비스마다 · /q/<질문>/ GenRank 질문마다
"""
import json
import math
import os
import pathlib
import re
import shutil
from collections import Counter
from html import escape as E

import measure

H = pathlib.Path(__file__).resolve().parent
OUT = H / "dist"
WORD = {"back": "안 열림", "some": "가끔 열림", "ok": "열림", "unknown": "모름"}
SAMPLE = "사진은 여기 https://photos.google.com\n자료는 https://drive.google.com\n회의는 https://zoom.us 에서 봐요"  # 누르면 정말 열리는 주소만 쓴다
OPEN = {"icloud": "www.icloud.com/photos", "line": "line.me/ko"}  # 대신 쓸 서비스를 여는 자리. 없으면 재는 주소
NOTE = {"icloud": "아이폰에서 만들기 쉬워요"}

# 링크 없이 보내는 법. 다시 올리기 어려운 갈래(영상, 지도)는 이것을 먼저 보여 준다. 남의 영상을 내려받아 올리라고 권하지 않는다
HOW = {
    "사진": "한두 장이면 링크 대신 사진을 메신저로 바로 보내세요.",
    "파일": "작은 파일이면 링크 대신 파일을 메신저로 바로 보내세요.",
    "큰 파일": "여러 개로 나눠 메신저로 바로 보내도 돼요.",
    "영상": "내가 찍은 영상이면 파일을 다시 올려 새 링크를 만드세요. 남의 영상은 제목과 볼 만한 부분을 글로 적어 보내세요.",
    "회의": "전화나 위챗 영상 통화로 바꾸세요. 회의 번호를 알려 줘도 서비스가 막혀 있으면 못 들어올 수 있어요.",
    "문서": "읽기만 할 문서면 PDF로 저장해 파일로 보내세요. 함께 고칠 문서면 내용을 메신저에 붙여 보내고, 받은 답을 문서에 옮기세요.",
    "설문": "질문을 글로 보내고, 받은 답을 대신 적어 넣어도 돼요.",
    "일정": "날짜와 시간, 장소를 글로 적으세요. 중국은 한국보다 1시간 늦으니 어느 나라 시각인지도 적으세요.",
    "연락": "초대 링크 대신 위챗에서 서로 친구로 추가하세요.",
    "글": "내가 쓴 글이면 내용을 메시지에 붙이고 사진은 따로 보내세요. 남의 글은 제목과 요점을 적어 보내세요.",
    "지도": "장소 이름과 주소를 글로 적고, 지도 화면을 캡처해 같이 보내세요.",
    "코드": "볼 파일만 압축해 메신저로 바로 보내세요.",
}
FIRST = ["영상", "지도"]


def js(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def josa(w, a, b):
    c = ord(w.rstrip(")")[-1])
    f = (c - 44032) % 28 if 44032 <= c <= 55203 else 0
    return w + (a if f and not (b == "로" and f == 8) else b)


def day(at):
    return f"{int(at[5:7])}월 {int(at[8:10])}일"


def place(lat, lng):
    m = lambda a: math.log(math.tan(math.pi / 4 + math.radians(a) / 2))
    c = 390 / math.radians(28.5)
    return round(max(8, math.radians(lng - 103) * c), 1), round(max(14, min(345, (m(42.5) - m(lat)) * c)), 1)


def places(P):
    """도시와 통신사가 같은 기록은 한 줄로 묶는다 → [(도시, 통신사, 잰 수, 열린 수)]"""
    out = {}
    for p in P:
        out.setdefault((p["city"], network(p["network"])), []).append(p["ok"])
    return [(c, n, len(v), sum(v)) for (c, n), v in out.items()]


def spots(P):
    """어디서나 결과가 같으면 도시를 한 줄로 묶는다. 같은 줄을 되풀이하지 않는다"""
    L = places(P)
    if len(L) > 1 and (all(k == 0 for *_, k in L) or all(k == m for *_, m, k in L)):
        names = lambda x: ", ".join(dict.fromkeys(x))
        return [(names(c for c, *_ in L), names(w for _, w, *_ in L), sum(m for *_, m, _ in L), sum(k for *_, k in L))]
    return L


def by_result(P, city):
    """도시별 결과는 지도가 말하니 모두 접어 둔다. 도시를 결과별로 한 줄씩, 통신사와 횟수는 횟수가 같은 곳끼리 묶는다"""
    towns, same = {}, {}
    for c, w, m, k in places(P):
        name = city.get(c, c)
        towns.setdefault(name, []).append((m, k))
        same.setdefault((m, k), []).append(f"{name}({w})")
    lines = {"back": [], "some": [], "ok": []}
    for name, x in towns.items():
        m, k = sum(a for a, _ in x), sum(b for _, b in x)
        lines["ok" if k == m else "some" if k else "back"].append(name)
    label = {"back": "안 열린 곳", "some": "가끔 열린 곳", "ok": "열린 곳"}
    out = "".join(f'<p><b class="{v}">{label[v]}</b>: {E(", ".join(x))}</p>' for v, x in lines.items() if x)
    return out and '<details><summary class="b3">통신사와 횟수 보기</summary>' + out + "".join(f'<p>{m}번 중 {k}번 열림: {E(", ".join(x))}</p>' for (m, k), x in same.items()) + "</details>"


def network(n):
    return next((k for w, k in (("unicom", "차이나유니콤"), ("mobile", "차이나모바일"), ("telecom", "차이나텔레콤"), ("chinanet", "차이나텔레콤")) if w in n.lower()), n)


def alternatives(S, V, G, count):
    """갈래 → 대신 보낼 서비스. 맡을 수 있고, 중국에서 열리고, AI 답변이 많이 추천한 차례로. 그 갈래 질문에 안 나온 서비스는 가장 많이 나온 질문을 근거로 뒤에 둔다."""
    out = {}
    for g in {s["group"] for s in S}:
        n = lambda i, q: sum(i in a["ids"] for a in q["answers"])
        found = []
        for s in S:
            if g in s["does"] and V[s["id"]] == "ok":
                own, m, slug = max((q["group"] == g and n(s["id"], q) > 0, n(s["id"], q), k) for k, q in G["questions"].items())
                t = f"AI 답 {len(G['questions'][slug]['answers'])}편 중 {m}편" if m else ""
                found.append(((-own, -m, s["id"] in NOTE), {"id": s["id"], "open": OPEN.get(s["id"], s["probe"]), "q": slug if m else None, "t": [t, count(s["id"]).removesuffix(" 열림"), NOTE.get(s["id"], "")]}))
        out[g] = [x for _, x in sorted(found, key=lambda x: x[0])]
    return {g: a for g, a in out.items() if a}


def together(A):
    """대신 쓸 서비스에 똑같은 값은 목록 위에 한 번만 적는다 → (위에 적을 글, 줄마다 남길 글, 출처 줄에 질문과 함께 적을 AI 답 수). app.js 의 together 와 같다"""
    r, c = (len(A) > 1 and A[0]["t"][k] != "" and len({a["t"][k] for a in A}) == 1 for k in (0, 1))
    r = r and len({a["q"] for a in A}) == 1  # 같은 질문에서 센 수일 때만 묶는다
    top = ""
    if c:
        top = ("아래 두 곳은 " if len(A) == 2 else "아래 세 곳은 ") + A[0]["t"][1] + " 열렸어요."
    rest = [[x for x in (t[0] + "이 추천" if t[0] and not r and q == A[0]["q"] else "", t[1] + " 열림" if t[1] and not c else "", t[2]) if x] for t, q in ((a["t"], a["q"]) for a in A)]  # 출처 줄에 적는 질문과 다른 질문에서 센 수는 적지 않는다
    return top, ["\n".join(x) for x in rest], ("둘 다 " if len(A) == 2 else "셋 다 ") + A[0]["t"][0] + "에 나왔어요. " if r else ""


def facts(V, G):
    """AI 답변 가운데 중국에서 되돌아오는 서비스를 말한 것과, 막힌다고 알린 것"""
    A = [a for q in G["questions"].values() for a in q["answers"]]
    hit = [a for a in A if any(V.get(i) == "back" for i in a["ids"])]
    return {"answers": len(A), "hit": len(hit), "warn": sum(a["warn"] for a in hit)}


def main():
    site = os.environ.get("SITE", "")
    S, hist = measure.services(), measure.history()
    last, G = measure.latest(hist), json.loads((H / "data/genrank.json").read_text(encoding="utf-8"))
    city = json.loads((H / "data/cities.json").read_text(encoding="utf-8"))
    V = {s["id"]: measure.verdict(last[s["id"]]["probes"]) if s["id"] in last else "unknown" for s in S}
    by, F = {s["id"]: s for s in S}, facts(V, G)
    cn = lambda i: [p for p in last[i]["probes"] if p["country"] == "CN"] if i in last else []
    count = lambda i: f"중국에서 {len(cn(i))}번 중 {sum(p['ok'] for p in cn(i))}번 열림" if V[i] != "unknown" else "아직 판단하지 못함"
    alt = alternatives(S, V, G, count)
    week = f"{int(G['week'][:4])}년 {int(G['week'][5:7])}월 {int(G['week'][8:10])}일부터 한 주".replace("년 ", "년\u00a0").replace("월 ", "월\u00a0")
    logo = lambda i: (H / f"data/logos/{i}.webp").is_file()

    if OUT.is_dir():
        shutil.rmtree(OUT)
    OUT.mkdir()
    shutil.copytree(H / "data/logos", OUT / "logos", ignore=shutil.ignore_patterns("*.json"))
    for f in ("icon-192.png", "icon-512.png", "og.png"):
        if (H / "data" / f).is_file():
            shutil.copy(H / "data" / f, OUT / f)
    if (H / "data/og").is_dir():
        shutil.copytree(H / "data/og", OUT / "og")
    (OUT / "manifest.webmanifest").write_text(json.dumps({
        "name": "반송주의", "short_name": "반송주의", "lang": "ko", "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#12707f", "theme_color": "#12707f",
        "icons": [{"src": f"icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png"} for n in (192, 512)],
        "share_target": {"action": "./", "method": "GET", "params": {"title": "title", "text": "text", "url": "url"}}}, ensure_ascii=False), encoding="utf-8")

    data = {"s": [{"id": s["id"], "n": s["name"], "h": s["links"], "b": s["probe"], "g": s["group"], "ic": logo(s["id"]), "v": V[s["id"]], "d": day(last[s["id"]]["at"]) if s["id"] in last else "",
                   "p": [dict(zip("xy", place(p["lat"], p["lng"])), c=city.get(p["city"], p["city"]), ok=p["ok"]) for p in cn(s["id"])] if V[s["id"]] != "unknown" else []} for s in S],
            "alt": alt, "how": HOW, "first": FIRST, "qs": [], "city": city, "w": week, "u": {k: [q["url"], q["text"]] for k, q in G["questions"].items()}}
    t = (H / "template.html").read_text(encoding="utf-8")
    key = '<p class="key"><b class="back">빨강</b> 안 열림 <b class="ok">초록</b> 열림 <b class="some">황토</b> 가끔 열림</p>'
    picture = '<div class="map"><svg viewBox="0 0 390 345" role="img" aria-label="서울에서 중국 도시들로 편지가 날아가는 지도">' + (H / "data/map.svg.txt").read_text(encoding="utf-8") + '<g id="ways"></g><g id="pins"></g><g id="let"></g></svg></div>'
    fixed = {"WEEK": week, "WHEN": day(max(r["at"] for r in last.values())), "APP": (H / "app.js").read_text(encoding="utf-8")}
    idx = "" if site else "index.html"
    urls = []

    def write(path, kind, ids, **k):
        root, slug = "../" * path.count("/") if path else "", path.strip("/").replace("/", "-")
        full = {**fixed, "ROOT": root or "./", "IDX": idx, "KIND": kind, "OG": (site or root) + (f"og/{slug}.jpg" if (OUT / "og" / f"{slug}.jpg").is_file() else "og.png"), "CANON": f'<link rel="canonical" href="{site}{path}"><meta property="og:url" content="{site}{path}">' if site else "",
                "DATA": js({**data, "page": {"k": kind, "ids": ids}}), "LEAD": "", "NAV": f'<a href="{root or "./"}{idx}">메시지 검사하기</a>' if path else '<a href="#all">재 보는 서비스</a>', **k}
        full.setdefault("TOP", f'<div class="pl">{picture}{key}</div>')
        d = OUT / path
        d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(re.sub(r"\{\{(\w+)\}\}", lambda m: full[m[1]], t), encoding="utf-8")
        urls.append(path)

    stamp = lambda i, r: '<span class="stamp" aria-hidden="true">' + (f'<img src="{r}logos/{i}.webp" alt="" width="34" height="34">' if logo(i) else f"<i>{E(by[i]['name'][0])}</i>") + "</span>"
    # 줄에는 결과를 한 번만 적는다: 잰 횟수(small)를 적으면 반송·도착 글자는 뺀다
    row = lambda i, r, small="": f'<li><a class="rw" href="{r}s/{i}/{idx}">{stamp(i, r)}<span>{E(by[i]["name"])}' + (f"<small>{E(small)}</small></span>" if small else f'</span><b class="v {V[i]}">{WORD[V[i]]}</b>') + "</a></li>"
    ask = {k: sum(any(V.get(i) == "back" for i in a["ids"]) for a in q["answers"]) for k, q in G["questions"].items()}
    # 여러 질문에서 센 숫자에는 그 질문 페이지를 모두 잇는다. 줄마다 되풀이하지 않고 한 번에 펼친다
    srcs = lambda ks: f'<p>출처: GenRank.com, 측정 주: {week}</p><details class="fold"><summary>GenRank.com 질문 페이지 {len(ks)}개</summary><div class="qs">' + "".join(f'<div><a href="{G["questions"][k]["url"]}">{E(G["questions"][k]["text"])}</a></div>' for k in ks) + "</div></details>"
    asked_row = lambda r, k, q: f'<div><a href="{r}q/{k}/{idx}">{E(q["text"])}</a></div>'

    def fold(rows, n, label):
        """앞의 n 개만 펴 두고 나머지는 접는다. 접힌 글도 첫 HTML 에는 들어 있다"""
        return "".join(rows[:n]) + (f'<details class="more"><summary>{label} {len(rows) - n}개 더 보기</summary>{"".join(rows[n:])}</details>' if len(rows) > n else "")

    qlist = lambda r, now="": '<div class="qs">' + fold([asked_row(r, k, q) for k, q in sorted(G["questions"].items(), key=lambda x: -ask[x[0]]) if k != now], 4, "질문") + "</div>"
    warn = f"중국에서 막힌다고 알려 준 답은 {F['warn']}편이에요." if F["warn"] else "중국에서 막힌다고 알려 준 답은 없어요."
    fact = lambda r: (f'<section class="fact"><h2>AI는 중국에서 안 열리는 서비스도 자주 권해요</h2><p>AI 답 {F["answers"]}편 중 {F["hit"]}편이 그랬어요. {warn}</p><p>링크를 주고받는 서비스를 물은 질문 {len(G["questions"])}개의 답을 중국에서 열어 본 기록과 맞춰 봤어요.</p>{qlist(r)}'
                      f'{srcs(G["questions"])}</section>')
    group = lambda v: "".join(f'<li><a href="s/{s["id"]}/{idx}">{stamp(s["id"], "./")}{E(s["name"])}</a></li>' for s in S if V[s["id"]] == v)
    index = '<section class="idx" id="all"><h2>재 보는 서비스 ' + str(len(S)) + "개</h2><p>여기 없는 주소도 메시지에 넣으면 그 자리에서 열어 봐요.</p>" + "".join(f'<details{" open" if v == "some" else ""}><summary>{n} {sum(x == v for x in V.values())}개</summary><ul>{group(v)}</ul></details>' for v, n in (("back", "안 열림"), ("some", "가끔 열림"), ("ok", "열림"), ("unknown", "모름")) if group(v)) + "</section>"

    # 첫 장면: AI 답이 권한 서비스를 엽서 한 장씩으로 센다. 우리가 재는 서비스만 세고, 말한 차례는 모르니 많이 권한 순으로 적는다
    def cards(k):
        n = Counter(i for a in G["questions"][k]["answers"] for i in a["ids"] if V.get(i, "unknown") != "unknown")
        return sorted(([i, m] for i, m in n.items()), key=lambda x: (V[x[0]] != "back", V[x[0]] == "ok", -x[1]))
    lost = lambda k: sum(m for i, m in cards(k) if V[i] == "back") / max(1, sum(m for _, m in cards(k)))
    QS = [{"k": k, "t": q["text"], "u": q["url"], "a": len(q["answers"]), "o": len({x for a in q["answers"] for x in a["other"]}), "c": cards(k)} for k, q in sorted(G["questions"].items(), key=lambda x: (x[0] != "productivity-storage-best-general-2", -lost(x[0]))) if lost(k) >= .3 and sum(m for _, m in cards(k)) >= 15 and len(cards(k)) <= 8]
    counted = lambda q: f"AI 답 {q['a']}편에 나온 서비스를 셌어요. 중국에서 재 보지 않은 서비스 {q['o']}개는 빼고 셌어요."
    q0 = QS[0]
    tot, bk = sum(m for _, m in q0["c"]), sum(m for i, m in q0["c"] if V[i] == "back")
    scene = (f'<section class="sc" id="sc"><div class="pc"><div class="in"><p class="to">AI에게 물었어요</p><p class="hand" id="sq">{E(q0["t"])}</p>'
             f'<div class="ss" id="ss">' + "".join(f'<a href="s/{i}/{idx}"><span class="sp">{stamp(i, "./")}</span><span class="ln {V[i]}">{E(by[i]["name"])}</span></a>' for i, _ in q0["c"]) + '</div></div></div>'
             f'<div class="res"><h2 id="sr">AI가 권한 {tot}번 중 {bk}번은 중국에서 안 열리는 곳이에요</h2><p class="dim" id="sn">{counted(q0)}<br>출처: <a href="{q0["u"]}">GenRank.com의 이 질문</a>, {week}</p></div>'
             f'<div class="two"><button class="b2" type="button" id="nq">다른 질문</button><a class="b1" href="#f">내 메시지 검사하기</a></div><div class="mk">{picture}{key.replace("가끔 열림", "둘 다 있음")}</div></section>')
    ex = [i for i in ("gphotos", "gdrive", "zoom")]
    n = sum(V[i] in ("back", "some") for i in ex)
    swap = lambda i: alt.get(by[i]["group"], [{}])[0]
    src_ = lambda k: f' 출처: <a href="{G["questions"][k]["url"]}">GenRank.com의 이 질문</a>, {week}' if k else ""
    first = "".join(row(i, "./", count(i)) + (f'<li class="how"><p>{josa(E(by[swap(i)["id"]]["name"]), "으로", "로")} 보내세요. {E(together([swap(i)])[1][0].splitlines()[0])}.{src_(swap(i)["q"])}</p></li>' if V[i] in ("back", "some") and swap(i) else "") for i in ex)
    data["qs"] = QS
    write("", "home", [], TITLE="반송주의: 이 링크, 중국에 있는 사람도 열 수 있을까요?", DESC="중국에 있는 사람에게 메시지를 보내기 전에 붙여넣으세요. 구글 드라이브, 유튜브, 줌 링크가 지금 중국 통신사 인터넷에서 열리는지 그 자리에서 열어 보고, 바꿔 보낼 메시지를 만들어 줍니다.",
          H1="이 링크, 중국에 있는 사람도 열 수 있을까요?", LEAD='<p id="lead">메시지를 붙여넣으면 지금 중국에서 링크를 열어 봐요.</p><a class="news" id="news" href="#bx" hidden></a>',
          TOP='<i id="f"></i><form><div class="pc"><div class="in"><div class="st" id="st"></div><div id="msg" hidden></div>'
              f'<textarea aria-label="보낼 메시지" placeholder="보내려던 메시지를 여기에 붙여넣으세요" spellcheck="false">{E(SAMPLE)}</textarea><p class="ad"><span id="ex">받는 곳 중국</span><button class="b3" type="button" id="edit" hidden>직접 고치기</button></p></div></div>'
              f'<div class="toast" role="status" id="to">{day(max(last[i]["at"] for i in ex))}에는 링크 {n}개가 안 열렸어요</div><div class="two"><button class="b2" type="button" id="paste">붙여넣기</button><button class="b1">지금 중국에서 열어 보기</button></div>'
              '<p class="hint">붙여넣은 글은 이 기기에서만 읽어요. 링크는 사이트 이름만 중국 측정 서버로 보내요.</p></form>',
          BODY=f'<section class="lv" id="lv" hidden>{picture.replace(chr(34) + "ways", chr(34) + "lways").replace(chr(34) + "pins", chr(34) + "lpins").replace(chr(34) + "let" + chr(34), chr(34) + "llet" + chr(34))}<ul id="lr"></ul>{key.replace("가끔 열림", "둘 다 있음")}</section><section class="paper" id="pa"><h2>이렇게 바꾸세요</h2><ul class="rows">{first}</ul></section><section class="box"><h2>내 편지함</h2><ul id="bx"><li>자주 보내는 링크를 넣어 두면, 다음에 왔을 때 바뀐 것을 알려 줘요.</li></ul><button class="b2" type="button" id="cal" hidden>매주 다시 확인하게 달력에 넣기</button></section><div class="ask"><h2>AI가 권한 곳은 중국에서 열릴까요?</h2></div>{scene}{fact("./")}{index}')

    data["qs"] = []
    head = {"back": "링크는 중국에서 안 열려요", "some": "링크, 중국에서 안 열리는 곳도 있어요", "ok": "링크는 중국에서도 열려요", "unknown": "링크는 아직 몰라요"}
    for s in S:
        i, r, v = s["id"], "../../", V[s["id"]]
        P = cn(i)
        days = {}
        for x in hist:
            if x["id"] == i and measure.verdict(x["probes"]) != "unknown":
                days[x["at"][:10]] = x
        mixed = len({measure.verdict(x["probes"]) for x in days.values()}) > 1  # 날마다 결과가 달랐으면 제목 아래에서 먼저 말한다
        said = head[v].replace("중국에서 안", "중국에서 거의 안") if v == "back" and any(p["ok"] for p in P) else head[v]
        asked = [(k, q, sum(i in a["ids"] for a in q["answers"])) for k, q in G["questions"].items()]
        asked = sorted((x for x in asked if x[2]), key=lambda x: -x[2])
        A = [a for a in alt.get(s["group"], []) if a["id"] != i][:3]
        top, rest, both = together(A)
        body = '<section class="paper">'  # 지도 다음에는 바로 할 일이 온다. 언제 어떻게 쟀는지는 그 아래에 적는다
        if v in ("back", "some"):
            body += f'<h2>대신 이렇게 보내세요</h2><p>{HOW.get(s["group"], "내용을 메시지에 붙이거나 화면을 캡처해 보내세요.")}{" 링크가 꼭 필요하면 아래에서 새로 만드세요." if A else ""}{" " + top if top else ""}</p>' + ('<ul class="rows">' + "".join(f'<li><a class="go2" href="https://{a["open"]}" target="_blank" rel="noopener">{stamp(a["id"], r)}<span>{E(by[a["id"]]["name"])}{f"<small>{E(x)}</small>" if x else ""}</span><b>열기</b></a></li>' for a, x in zip(A, rest)) + "</ul>" + (f'<p class="dim">AI에게 「{E(G["questions"][A[0]["q"]]["text"])}」라고 물은 답을 셌어요. {both}출처: <a class="src" href="{G["questions"][A[0]["q"]]["url"]}">GenRank.com</a>, {week}</p>' if A[0]["q"] else "") if A else "")
        body += f'<div class="acts"><a class="b1" href="{r}{idx}">내 메시지 검사하기</a>' + (f'<a class="b2" href="https://{OPEN.get(i, s["probe"])}" target="_blank" rel="noopener">{E(s["name"])} 열기</a>' if v == "ok" else "") + "</div></section>"
        log = {}  # 결과가 같은 날은 한 줄로 묶는다. 주소와 날짜, 통신사는 이 기록 한 곳에만 적는다
        for d, x in sorted(days.items(), reverse=True)[:14]:
            ok = [p["ok"] for p in x["probes"] if p["country"] == "CN"]
            log.setdefault(f"중국에서 {len(ok)}번 중 {sum(ok)}번 열림", []).append(day(d))
        body += f'<section class="box"><h2>열어 본 기록</h2><p>{E(", ".join(s["links"]))} 주소를 열어 봤어요.</p>' + ("<ul>" + "".join(f'<li><b>{", ".join(ds)}</b><p>{"날마다 " if len(ds) > 1 else ""}{t_}</p></li>' for t_, ds in log.items()) + "</ul>" if log else f'<p>{day(last[i]["at"])}에 재 봤지만 판단하지 못했어요</p>') + by_result(P, city) + "</section>"
        if asked:
            same = {}  # 권한 답 수가 같은 질문은 한 소제목 아래에 묶는다
            for k, q, n_ in asked:
                same.setdefault(f'{len(q["answers"])}편 중 {n_}편', []).append(asked_row(r, k, q))
            body += f'<section class="fact"><h2>{josa(E(s["name"]), "을", "를")} 권한 AI 답</h2>' + "".join(f'<h3>{t_}</h3><div class="qs">{"".join(x)}</div>' for t_, x in same.items()) + f'{srcs([k for k, _, _ in asked])}</section>'
        write(f"s/{i}/", "s", [i], TITLE=f"{s['name']} 링크, 중국에서 열릴까요? | 반송주의", DESC=f"{s['name']} {said}. {count(i)}. 중국 통신사 인터넷에서 직접 연 기록과 대신 보낼 서비스를 보여 줍니다.",
              H1=f"{E(s['name'])} {said}", LEAD="<p>날마다 결과가 달랐어요. 제목은 가장 최근에 잰 결과예요.</p>" if mixed else "", BODY=body)

    for k, q in G["questions"].items():
        r, n_ = "../../", len(q["answers"])
        c = {i: sum(i in a["ids"] for a in q["answers"]) for i in by}
        ids = sorted((i for i in c if c[i]), key=lambda i: -c[i])
        other = {}
        for a in q["answers"]:
            for o in a["other"]:
                other[o] = other.get(o, 0) + 1
        o5 = [x for x, m in sorted(other.items(), key=lambda x: -x[1]) if m > 1][:8]
        good = [i for i in ids if V[i] == "ok"]
        say = f"AI가 추천한 것 중 {', '.join(by[i]['name'] for i in good[:3])}{josa(by[good[:3][-1]]['name'], '은', '는')[len(by[good[:3][-1]]['name']):]} 중국에서도 열려요." if good else "AI가 추천한 것 중 우리가 재 본 것은 모두 안 열리는 곳이 있어요."
        n1, n0 = sum(m for _, m in cards(k)), sum(m for i, m in cards(k) if V[i] == "back")
        lead_ = f"{'우리가 재 본 서비스만 세면, ' if other else ''}AI가 권한 {n1}번 중 {n0}번은 중국에서 안 열리는 곳이에요." if n0 else "여기서 AI가 권한 것 중 거의 안 열리는 서비스는 없어요."
        lead = next((i for i in ids if V[i] in ("back", "some")), ids[0])  # 지도에는 하나만: 되돌아온 것 가운데 가장 많이 추천된 서비스
        write(f"q/{k}/", "q", [lead], TOP=f'<div class="pl"><p class="cap">{E(by[lead]["name"])} 링크를 열어 본 곳</p>{picture}{key}</div>', TITLE=f"{q['text']} 중국에서도 열리는 것만 | 반송주의", DESC=f"{q['text']} AI 답변 {n_}편이 추천한 서비스를 중국 통신사 인터넷에서 열어 봤어요. {say}",
              H1=f"“{E(q['text'])}”", LEAD=f"<p>{E(lead_)}</p>",
              BODY=f'<section class="paper"><h2>AI가 많이 권한 순서</h2><p class="dim">열리는지는 {day(max(last[i]["at"] for i in ids))}까지의 기록이에요.</p>' + "".join(f'<h3>{n_}편 중 {m}편</h3><ul class="rows">' + "".join(row(i, r) for i in ids if c[i] == m) + "</ul>" for m in sorted({c[i] for i in ids}, reverse=True))
              + (f'<p class="dim">아직 안 재 본 추천: {E(", ".join(o5))}</p>' if o5 else "") + f'<p>출처: <a class="src" href="{q["url"]}">GenRank.com의 이 질문</a><br>측정 주: {week}</p><div class="acts"><a class="b1" href="{r}{idx}">내 메시지 검사하기</a></div></section>'
              f'<section class="box"><h2>답마다 권한 것</h2><ul>' + "".join(f'<li><b>{E(a["by"])}</b><div class="pks">' + ("".join(f'<span class="pk">{E(by[i]["name"])}</span>' for i in a["ids"]) or "우리가 재는 서비스를 말하지 않음") + f'</div><p>{"중국에서 막힌다고 알렸어요" if a["warn"] else "중국에서 막히는지는 말하지 않았어요"}</p></li>' for a in q["answers"]) + "</ul></section>"
              f'<section class="fact"><h2>다른 질문</h2>{qlist(r, k)}</section>')

    (OUT / "robots.txt").write_text("User-agent: *\nAllow: /\n" + (f"Sitemap: {site}sitemap.xml\n" if site else ""), encoding="utf-8")
    if site:
        (OUT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(f"<url><loc>{site}{u}</loc></url>" for u in urls) + "</urlset>", encoding="utf-8")
    print(len(urls), "개 주소", F, {w: sum(x == w for x in V.values()) for w in WORD})


if __name__ == "__main__":
    main()
