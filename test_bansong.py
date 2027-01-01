import json
import re
import subprocess

import build
import fetch_genrank
import measure


def P(cn, kr=(1,)):
    return [{"country": "CN", "ok": bool(o)} for o in cn] + [{"country": "KR", "ok": bool(o)} for o in kr]


def test_verdict():
    assert [measure.verdict(P(x)) for x in ([0, 0, 0, 0], [1, 0, 0, 0], [1, 1, 0, 0], [1, 1, 1, 0], [1, 1, 1, 1], [1, 1, 1, 0, 1, 1, 1, 1])] == ["back", "back", "some", "some", "ok", "ok"]


def test_not_open_in_korea_means_we_do_not_know():
    """카카오맵과 쿠팡은 한국에서도 403 이라 중국 탓이라고 할 수 없다."""
    assert measure.verdict(P([0, 0, 0, 0], [0])) == "unknown" and measure.verdict(P([1, 1], [1])) == "unknown"
    kr403 = {"country": "KR", "ok": False, "code": 403}
    assert measure.verdict([{"country": "CN", "ok": False, "code": None}] * 4 + [kr403]) == "back"
    assert measure.verdict([{"country": "CN", "ok": False, "code": 403}] * 4 + [kr403]) == "unknown"
    assert not measure.opened(403) and not measure.opened(None) and measure.opened(404)


def test_unknown_record_does_not_hide_a_known_one():
    a, b = {"id": "a", "probes": P([1, 1, 1, 1])}, {"id": "a", "probes": P([1, 1, 1, 1], [0])}
    assert measure.latest([a, b])["a"] is a


def test_services_are_measured_at_the_real_destination():
    """forms.gle 와 1drv.ms 는 열려도 도착지가 막힌다(12/29). 짧은 주소로 재면 거짓 도착이 된다."""
    S = measure.services()
    assert len({s["id"] for s in S}) == len(S) >= 45
    assert not {s["probe"] for s in S} & {"forms.gle", "1drv.ms", "we.tl", "naver.me", "photos.app.goo.gl"}
    links = [x for s in S for x in s["links"]]
    assert len(links) == len(set(links))


def test_genrank_answers_are_counted_once_and_warnings_found():
    S = [{"id": "g", "alias": ["Google Drive", "구글 드라이브"]}]
    r = [{"status": "ok", "entities": [{"name": "Google Drive"}, {"name": "구글 드라이브"}, {"name": "Box"}], "response_text": "구글 드라이브는 중국에서 접속이 차단됩니다."},
         {"status": "ok", "entities": [], "response_text": "중국 거래처라면 Fadada 를 보세요."}, {"status": "error", "entities": [], "response_text": None}]
    assert fetch_genrank.read(r, S) == [{"by": "", "ids": ["g"], "other": ["Box"], "china": True, "warn": True}, {"by": "", "ids": [], "other": [], "china": True, "warn": False}]


def test_alternative_is_open_and_most_recommended():
    S = [{"id": i, "name": i, "group": "사진", "does": d, "probe": i} for i, d in (("a", []), ("b", ["사진"]), ("c", ["사진"]), ("d", ["사진"]))]
    G = {"questions": {"q": {"group": "사진", "text": "?", "answers": [{"ids": ["b", "c"]}, {"ids": ["c", "d"]}, {"ids": ["d"]}, {"ids": ["d"]}]}}}
    assert [x["id"] for x in build.alternatives(S, {"a": "ok", "b": "ok", "c": "ok", "d": "back"}, G, lambda i: "")["사진"]] == ["c", "b"]


JS = """const D={s:[{id:'gdocs',h:['docs.google.com']},{id:'gforms',h:['forms.gle','docs.google.com/forms']},{id:'zoom',h:['zoom.us']}],page:{k:'x',ids:[]},alt:{}},R='',IDX='';
globalThis.matchMedia=()=>({matches:false});globalThis.document={body:{classList:{add(){}}},querySelector(){}};
"""


def test_links_in_a_message(tmp_path):
    src = JS + (build.H / "app.js").read_text(encoding="utf-8") + """
    const f=(t)=>links(t).map(x=>[x.u,x.s?x.s.id:x.kind]);
    console.log(JSON.stringify([f('폼 https://docs.google.com/forms/d/1 문서 docs.google.com/document/2, 회의(https://us02.zoom.us/j/3)에서'),f('a@example.com 으로 report.pdf 보냈어요. naver.me/abc https://example.co.kr/가격 3.5배'),f('링크 없음')]));"""
    (tmp_path / "t.mjs").write_text(src, encoding="utf-8")
    out = json.loads(subprocess.run(["node", str(tmp_path / "t.mjs")], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    assert out == [[["https://docs.google.com/forms/d/1", "gforms"], ["docs.google.com/document/2", "gdocs"], ["https://us02.zoom.us/j/3", "zoom"]],
                   [["naver.me/abc", "short"], ["https://example.co.kr/", "live"]], []]


def test_every_page_is_filled_and_has_its_own_title():
    build.main()
    pages = list(build.OUT.rglob("index.html"))
    text = [p.read_text(encoding="utf-8") for p in pages]
    assert len(pages) == 1 + len(measure.services()) + len(fetch_genrank.QUESTIONS)
    assert len({re.search("<title>(.*?)</title>", t)[1] for t in text}) == len(pages)
    assert all("출처: <a" in t and "GenRank.com" in t and "측정 주" in t and "{{" not in t.split("<script>")[0] for t in text)
    assert "안 열리는 곳이에요" in text[pages.index(build.OUT / "index.html")].split("<script>")[0]


def test_public_build_has_addresses(monkeypatch):
    monkeypatch.setenv("SITE", "https://example.com/")
    build.main()
    assert "<loc>https://example.com/s/gdrive/</loc>" in (build.OUT / "sitemap.xml").read_text(encoding="utf-8")
    assert 'rel="canonical" href="https://example.com/s/gdrive/"' in (build.OUT / "s/gdrive/index.html").read_text(encoding="utf-8")
    monkeypatch.delenv("SITE")
    build.main()


def test_every_group_says_how_to_send_without_a_link():
    risky = {s["group"] for s in measure.services() if s["id"] in measure.latest(measure.history()) and measure.verdict(measure.latest(measure.history())[s["id"]]["probes"]) in ("back", "some")}
    assert risky <= set(build.HOW)


def test_first_scene_counts_every_recommendation_once():
    """첫 장면의 숫자는 GenRank 답과 우리 기록에서 다시 센 것과 같고, JS 없이도 첫 HTML 에 있다."""
    build.main()
    last, q = measure.latest(measure.history()), json.loads((build.H / "data/genrank.json").read_text(encoding="utf-8"))["questions"]["productivity-storage-best-general-2"]
    said = [measure.verdict(last[i]["probes"]) for a in q["answers"] for i in a["ids"] if i in last]
    said = [v for v in said if v != "unknown"]
    html = (build.OUT / "index.html").read_text(encoding="utf-8").split("<script>")[0]
    assert f"AI가 권한 {len(said)}번 중 {said.count('back')}번은 중국에서 안 열리는 곳이에요" in html and q["text"] in html


def test_counts_are_only_shown_for_the_question_named_as_the_source():
    A = [{"q": q, "t": [f"AI 답 6편 중 {n}편", "중국에서 4번 중 4번", ""]} for q, n in (("가", 4), ("가", 4), ("나", 4))]
    assert build.together(A) == ("아래 세 곳은 중국에서 4번 중 4번 열렸어요.", ["AI 답 6편 중 4편이 추천"] * 2 + [""], "")
    assert build.together(A[:2]) == ("아래 두 곳은 중국에서 4번 중 4번 열렸어요.", ["", ""], "둘 다 AI 답 6편 중 4편에 나왔어요. ")


def test_live_look_reports_each_city_and_then_the_verdict(tmp_path):
    """도시마다 답이 오는 대로 알려 주고, 모두 막히면 반송, 모두 열리면 도착. 밖으로는 도메인만 나간다."""
    src = JS.replace("page:{", "city:{Beijing:'베이징'},page:{") + (build.H / "app.js").read_text(encoding="utf-8") + """
    pace=1; const sent=[]; let code, turn_=0;
    const rep=(n)=>[0,1,2,3].map(i=>({probe:{country:'CN',city:'Beijing',latitude:39.9,longitude:116.4},result:i<n?{status:'finished',statusCode:code}:{status:'in-progress'}})).concat({probe:{country:'KR',city:'Seoul',latitude:37,longitude:127},result:{status:'finished',statusCode:200}});
    globalThis.fetch=async(u,o)=>{ if(o){sent.push(JSON.parse(o.body).target);turn_=0;return new Response('{"id":"1"}',{status:202});} turn_++; return new Response(JSON.stringify({status:turn_>1?'finished':'in-progress',results:rep(turn_>1?4:1)})); };
    const out=[]; for(code of [200,null]){ const seen=[]; const r=await look('zoom.us',P=>seen.push(P.filter(p=>p.done).length)); out.push([r.v,seen,r.p[0].c]); }
    console.log(JSON.stringify([out,sent]));"""
    (tmp_path / "t.mjs").write_text(src, encoding="utf-8")
    out = json.loads(subprocess.run(["node", str(tmp_path / "t.mjs")], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    assert out == [[["ok", [1, 4], "베이징"], ["back", [1, 4], "베이징"]], ["zoom.us", "zoom.us"]]
