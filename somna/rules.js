// Somnas regler. Ren logik utan skärm eller lagring, så att den kan testas för sig.
(function (root) {
  "use strict";
  const DAY = 1440, MIN_WINDOW = 390, MAX_WINDOW = 540;
  const mins = t => { const m = /^(\d{2}):(\d{2})$/.exec(t || ""); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const hhmm = m => { m = ((Math.round(m) % DAY) + DAY) % DAY; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
  const span = (a, b) => ((mins(b) - mins(a)) % DAY + DAY) % DAY;
  const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const addDays = (s, n) => { const a = s.split("-").map(Number); return ymd(new Date(a[0], a[1] - 1, a[2] + n, 12)); };
  const dur = m => { m = Math.max(0, Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return h ? h + " tim" + (r ? " " + r + " min" : "") : r + " min"; };

  // En natt sparas under datumet för morgonen man vaknar.
  function calc(n) {
    if ([n.out, n.wake, n.up].some(t => mins(t) === null)) return { err: "Fyll i alla tre tiderna." };
    const tib = span(n.out, n.up), toWake = span(n.out, n.wake);
    if (tib < 60 || tib > 960) return { err: "Tiderna ger " + dur(tib) + " i sängen. Kontrollera klockslagen." };
    if (toWake > tib) return { err: "Du verkar ha vaknat efter att du gick upp. Kontrollera klockslagen." };
    const sleep = toWake - (n.onset || 0) - (n.waso || 0);
    if (sleep < 0) return { err: "Vakentiden blir längre än natten. Kontrollera svaren." };
    return { tib, sleep, awake: tib - sleep, eff: Math.round(sleep / tib * 100) };
  }
  // Tar med nätter från de senaste `days` dagarna, `back` dagar bakåt.
  function range(nights, today, days, back) {
    const end = addDays(today, -(back || 0)), start = addDays(end, -days + 1);
    return Object.keys(nights).filter(k => k >= start && k <= end).sort()
      .map(k => ({ key: k, n: nights[k], c: calc(nights[k]) })).filter(x => !x.c.err);
  }
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  function summary(list) {
    if (list.length < 3) return null;
    const tib = mean(list.map(x => x.c.tib)), sleep = mean(list.map(x => x.c.sleep));
    return {
      count: list.length, onset: Math.round(mean(list.map(x => x.n.onset || 0))),
      awake: Math.round(mean(list.map(x => x.c.awake))), sleep: Math.round(sleep), tib: Math.round(tib),
      eff: Math.round(sleep / tib * 100), rest: mean(list.map(x => x.n.rest).filter(Boolean)),
      pill: list.filter(x => x.n.med === "tablett").length, warm: list.filter(x => x.n.warm).length
    };
  }
  // Varsam sömnkompression: högst 30 minuter senare per vecka, aldrig under 6,5 timme.
  function proposal(nights, set, today) {
    const list = range(nights, today, 7), s = summary(list);
    if (!s || s.count < 5) return { kind: "wait", left: 5 - list.length };
    if (set.changed && set.changed > addDays(today, -7)) return { kind: "settle" };
    const win = span(set.bed, set.rise);
    if (s.pill >= 3) return { kind: "pill" };
    if (s.eff < 80) {
      const next = Math.max(MIN_WINDOW, win - 30, Math.ceil((Math.min(win, s.tib) - 15) / 15) * 15);
      return next < win ? { kind: "later", bed: hhmm(mins(set.rise) - next), eff: s.eff } : { kind: "floor", eff: s.eff };
    }
    if (s.eff >= 90 && win < MAX_WINDOW) return { kind: "earlier", bed: hhmm(mins(set.rise) - Math.min(MAX_WINDOW, win + 15)), eff: s.eff };
    return { kind: "keep", eff: s.eff };
  }
  // Pirr i benen som släpper vid rörelse, minst tre nätter på två veckor.
  const legs = (nights, today) => range(nights, today, 14).filter(x => [].concat(x.n.body || []).includes("ben") && x.n.ease === true).length >= 3;
  // Min kväll: frågar högst en sak åt gången. Behålla efter två veckor går före att lägga till nästa.
  function eveAsk(eve, today) {
    if (eve.snooze && eve.snooze > today) return null;
    const on = eve.steps.filter(s => s.on && s.t), i = eve.steps.findIndex(s => s.on && s.t && !s.kept && s.since && s.since <= addDays(today, -14));
    if (i >= 0) return { kind: "keep", i };
    const n = eve.steps.findIndex(s => !s.on && !s.rested && s.t);
    return n >= 0 && on.length && on.every(s => s.since && s.since <= addDays(today, -3)) ? { kind: "next", i: n } : null;
  }
  const nightKey = d => d.getHours() >= 12 ? addDays(ymd(d), 1) : ymd(d);
  const TIPS = [
    ["Gå ut i dagsljus", "Gärna tidigt och minst en kvart. Ljuset hjälper kroppen att veta när dagen börjar, och därmed när kvällen gör det."],
    ["Trött är inte samma sak som sömnig", "Trött är låg på energi. Sömnig är när ögonlocken faller. Det är sömnigheten som är signalen att lägga dig."],
    ["Ge oron en egen tid", "Sätt av tio minuter i eftermiddag. Skriv vad som gnager och ett möjligt nästa steg. Sedan får det vara."],
    ["Pausa innan kvällen", "Ta två korta pauser i dag utan skärm. Det är lättare att varva ner om varvet inte har stigit hela dagen."],
    ["Se över kaffet", "Koffein finns kvar länge i kroppen. Prova att lägga dagens sista kopp vid lunch i några dagar och se om det märks."],
    ["Rör på dig", "En promenad räcker. Lägg hårda pass tidigare än sena kvällen om du märker att de gör dig pigg."],
    ["Låt sängen vara till för sömn", "Jobb, mobil och funderingar får en annan plats. Då blir sängen en tydligare signal till kroppen."],
    ["Svalt och lätt", "Vaknar du varm, prova tunnare lager och svalare rum. Det är enklare att lägga till ett täcke än att bli av med värmen."]
  ];
  function tip(nights, today) {
    const n = nights[today], c = n && calc(n);
    if (c && !c.err && c.sleep < 300) return ["Ta det lugnt i dag", "Natten blev kort. Du behöver inte ta igen den. Gå och lägg dig när du är sömnig i kväll och gå upp vid din vanliga tid. Kör inte bil om du är sömnig."];
    return TIPS[Math.floor(Date.UTC(...today.split("-").map((x, i) => i === 1 ? x - 1 : +x)) / 864e5) % TIPS.length];
  }
  const api = { mins, hhmm, span, ymd, addDays, dur, calc, range, summary, proposal, legs, eveAsk, nightKey, tip, MIN_WINDOW };
  if (typeof module !== "undefined") module.exports = api; else root.Rules = api;
})(this);
