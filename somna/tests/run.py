# Webbläsartest med påhittade data. Kör från repots rot: python3 somna/tests/run.py [bildmapp]
import sys, json, threading, functools, http.server, datetime as dt
from playwright.sync_api import sync_playwright
shots = sys.argv[1] if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=".")); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/somna/"
def snap(p, n):
    if shots: p.screenshot(path=f"{shots}/{n}.png")
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    c = b.new_context(viewport={"width": 412, "height": 915}, locale="sv-SE", timezone_id="Europe/Stockholm"); p = c.new_page()
    errs = []; p.on("pageerror", lambda e: errs.append(str(e))); p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    days = {f"2026-03-{d:02}": {"sleepMin": 400, "sl": {"awake": 40}} for d in range(4, 11)}; hits = []
    def gh(r): hits.append(r.request.url); r.fulfill(json={"ok": True, "days": days, "errors": []}, headers={"access-control-allow-origin": "*"})
    c.route("https://script.google.com/**", gh)
    p.clock.install(time=dt.datetime(2026, 3, 10, 7, 30)); p.goto(URL); p.wait_for_selector("h1")
    snap(p, "1-idag")
    p.click("text=Fyll i natten"); p.click("text=Spara natten"); assert "Fyll i när" in p.inner_text("#fe")
    p.click("[data-body=lugn]"); p.click("[data-body=varv]"); p.click("[data-body=kropp]"); p.click("[data-body=ben]")
    assert p.locator("[data-body][aria-pressed=true]").count() == 3 and p.get_attribute("[data-body=lugn]", "aria-pressed") == "false"
    for n, v in (("waso", "30"), ("rest", "3"), ("ease", "true"), ("med", '"tablett"'), ("amt", '"1/4"')): p.click(f"[data-chip={n}][data-v='{v}']")
    p.fill("#t-asleep", "00:00"); p.fill("#t-wake", "06:30"); p.click("[data-chip=warm][data-v=true]"); assert p.input_value("#t-wake") == "06:30"
    snap(p, "2-morgon"); p.click("text=Spara natten"); assert "Natten är sparad" in p.inner_text("main")
    n = p.evaluate("JSON.parse(localStorage.somna_db).nights['2026-03-10']"); assert n["body"] == ["varv", "kropp", "ben"] and n["onset"] == 60 and "asleep" not in n and n["amt"] == "1/4" and n["ease"] is True and n["warm"] is True
    # tidigare natt, somnade 04.30, påbörjade svar följer med
    p.click("text=Ändra eller fyll i"); assert p.locator("[data-body][aria-pressed=true]").count() == 3; assert p.input_value("#t-asleep") == "00:00"; p.select_option("#nk", "2026-03-08")
    p.fill("#t-out", "23:30"); p.fill("#t-asleep", "04:30"); p.select_option("#nk", "2026-03-09"); assert p.input_value("#t-asleep") == "04:30"; snap(p, "9-tidigare")
    p.click("[data-chip=waso][data-v='0']"); p.click("[data-chip=rest][data-v='1']"); p.fill("#t-asleep", "23:00"); p.click("text=Spara natten"); assert "innan du släckte" in p.inner_text("#fe")
    p.fill("#t-asleep", "04:30"); p.click("text=Spara natten"); q = p.evaluate("JSON.parse(localStorage.somna_db).nights"); assert q["2026-03-09"]["onset"] == 300 and q["2026-03-09"]["out"] == "23:30" and "2026-03-08" not in q
    p.click("text=Ändra eller fyll i"); p.select_option("#nk", "2026-03-08"); p.click("text=Nej, inget alls"); p.click("[data-chip=rest][data-v='1']"); p.click("text=Spara natten")
    assert p.evaluate("JSON.parse(localStorage.somna_db).nights['2026-03-08'].onset") == 480; p.reload(); p.click("text=Ändra eller fyll i"); p.select_option("#nk", "2026-03-08"); assert p.get_attribute("[data-chip=none][data-v=true]", "aria-pressed") == "true"; p.click("text=Avbryt")
    p.evaluate("""()=>{const d=JSON.parse(localStorage.somna_db);[[4,'23:15',90,15],[5,'23:00',120,30],[6,'23:30',60,0],[7,'00:10',30,60],[8,'22:50',120,30],[9,'23:00',60,60]].forEach(([k,out,onset,waso])=>d.nights['2026-03-0'+k]={out,onset,waso,wake:'06:40',up:'07:00',rest:2,body:'ben',ease:true,med:'ingen',warm:false});localStorage.somna_db=JSON.stringify(d);localStorage.minform_gh=JSON.stringify({url:'https://script.google.com/macros/s/TEST/exec',key:'k1'})}""")
    p.reload(); p.click("[data-go=mer]"); snap(p, "3-mer"); p.click("text=Använd kopplingen från Min Form"); p.wait_for_selector("text=7 nätter hämtade")
    assert "key=k1" in hits[0] and "k1" not in p.evaluate("localStorage.somna_gh + localStorage.somna_db"), "nyckeln ska inte kopieras"
    p.click("[data-go=vecka]"); t = p.inner_text("main"); assert p.locator("#wl dt").count() == 7 and "6 tim 40 min" in p.inner_text("#wl")
    n0 = len(hits); p.click("[data-go=natt]"); p.clock.set_system_time(dt.datetime(2026, 3, 11, 6, 30)); p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(100); assert len(hits) == n0, "inget hämtas i nattläget"
    days["2026-03-11"] = {"sleepMin": 380, "sl": {"awake": 30}}; p.click("text=Lämna nattläget"); p.wait_for_timeout(800); assert p.evaluate("!!JSON.parse(localStorage.somna_db).watch['2026-03-11']"); assert len(hits) == n0 + 1
    p.evaluate("()=>{const d=JSON.parse(localStorage.somna_db),n=d.nights;d.nights={};localStorage.somna_db=JSON.stringify(d);window.name=JSON.stringify(n)}"); p.reload(); p.click("[data-go=vecka]"); assert p.locator("#wl dt").count() == 8, "listan ska synas utan egna nätter"; snap(p, "8-klocka")
    p.evaluate("()=>{const d=JSON.parse(localStorage.somna_db);d.nights=JSON.parse(window.name);localStorage.somna_db=JSON.stringify(d)}"); p.clock.set_system_time(dt.datetime(2026, 3, 10, 7, 40)); p.reload(); p.click("[data-go=vecka]"); assert "Klockans bild" in t and "Pirret i benen" in t; assert p.locator(".nights li").count() == 7
    snap(p, "4-vecka"); p.click("text=Se förslaget"); p.click("text=Ja, något av det"); assert "Behåll då" in p.inner_text("#ask")
    p.click("text=Se förslaget"); p.click("text=Nej, prova från"); assert p.evaluate("JSON.parse(localStorage.somna_db).set.bed") == "23:30"
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.clock.set_system_time(dt.datetime(2026, 3, 10, 22, 0)); p.click("[data-go=idag]"); p.fill("#th", "<img src=x onerror=alert(1)>"); p.click("text=Lägg undan"); snap(p, "5-kvall")
    p.click("[data-act=voice]") if p.locator("[data-act=voice]").count() else None
    assert p.locator(".steps li").count() == 1 and "Vill du lägga till" not in p.inner_text("main"); p.evaluate("scrollTo(0,0)"); p.wait_for_timeout(50); snap(p, "10-kvall")
    p.click("text=Starta spikmattan"); assert "till rätta" in p.inner_text("#ln"); p.click("text=Avsluta"); p.click("text=Lämna nattläget")
    p.clock.set_system_time(dt.datetime(2026, 3, 13, 22, 0)); p.click("[data-go=idag]"); p.click("text=Lägg till"); assert p.locator(".steps li").count() == 2
    p.clock.set_system_time(dt.datetime(2026, 3, 24, 22, 0)); p.click("[data-go=idag]"); p.click("text=Låt det vila"); assert p.locator(".steps li").count() == 1
    p.click("text=Ändra stegen"); p.fill("#e2", "Eget <b>steg</b>"); p.check("#c2"); p.check("#c1"); p.click("text=Spara stegen"); assert "Eget <b>steg</b>" in p.inner_text("main") and p.locator(".steps li").count() == 3
    p.clock.set_system_time(dt.datetime(2026, 3, 10, 22, 0)); p.click("[data-go=idag]")
    p.click("[data-act=scan]"); p.click("[data-act=scanLen][data-v='5']"); snap(p, "11-scan"); p.click("text=Tyngd och underlag"); assert "möter underlaget" in p.inner_text("#ln")
    for _ in range(80):
        if p.locator("text=En gång till").count(): break
        p.clock.run_for(10000); p.wait_for_timeout(20)
    assert p.locator("text=En gång till").count(); p.click("text=Tillbaka"); p.click("text=Kroppen är uppvarvad"); assert p.get_attribute("[data-act=scanLen][data-v='5']", "aria-pressed") == "true"; p.click("text=Tillbaka"); p.click("text=Lämna nattläget")
    p.click("[data-go=mer]"); p.click("[data-act=rate][data-v='0.65']"); assert p.evaluate("JSON.parse(localStorage.somna_db).rate") == .65
    p.clock.set_system_time(dt.datetime(2026, 3, 10, 22, 0)); p.click("[data-go=idag]")
    p.click("[data-go=natt]"); snap(p, "6-natt"); p.click("text=Rösten är på"); p.click("[data-act=pill]"); p.click("[data-g=vaken]"); assert "Stanna i sängen" in p.inner_text("#ln")
    p.click("text=Avsluta"); p.click("[data-act=pill]"); p.click("[data-g=vaken]"); assert "inte ligga kvar" in p.inner_text("#ln"); snap(p, "7-guide")
    for _ in range(40):
        if p.locator("#ln").count() == 0: break
        p.clock.run_for(10000); p.wait_for_timeout(20)
    assert p.locator("text=Tillbaka").count(), "guiden ska ta slut"
    p.click("text=Tillbaka"); p.click("text=Lämna nattläget")
    p.clock.set_system_time(dt.datetime(2026, 3, 11, 7, 0)); p.click("[data-go=idag]"); assert "<img" in p.inner_text("main") and p.locator("main img").count() == 0
    with p.expect_download() as d: p.click("[data-go=mer]"); p.click("text=Spara en kopia")
    f = d.value.path(); assert "k1" not in open(f).read()
    p.on("dialog", lambda x: x.accept()); p.click("text=Radera allt"); assert p.evaluate("localStorage.getItem('minform_gh')") and not p.evaluate("localStorage.getItem('somna_db')")
    p.click("[data-go=mer]"); p.set_input_files("#imp", {"name": "k.json", "mimeType": "application/json", "buffer": open(f, "rb").read()}); p.wait_for_function("localStorage.somna_db && Object.keys(JSON.parse(localStorage.somna_db).nights).length===7")
    p.evaluate("navigator.serviceWorker.ready.then(()=>1)"); c.set_offline(True); p.reload(); assert p.locator("h1").count(), "ska fungera utan nät"
    errs = [e for e in errs if "ERR_INTERNET" not in e]; assert not errs, errs
    b.close(); print("Alla webbläsartester godkända")
