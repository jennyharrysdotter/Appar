// Kör: node --test somna/tests/rules.test.js   (påhittade nätter)
const t = require("node:test"), a = require("node:assert"), R = require("../rules.js");
const N = (o = {}) => ({ out: "23:00", onset: 60, waso: 30, wake: "06:30", up: "07:00", rest: 3, med: "ingen", ...o });
const week = (o, n = 7) => Object.fromEntries([...Array(n)].map((_, i) => [R.addDays("2026-03-10", -i), N(o)]));
const S = { bed: "23:00", rise: "07:00", changed: null };
t("natt över midnatt", () => a.deepEqual(R.calc(N()), { tib: 480, sleep: 360, awake: 120, eff: 75 }));
t("natt efter midnatt", () => a.equal(R.calc(N({ out: "00:30", onset: 0, waso: 0 })).sleep, 360));
t("orimliga svar stoppas", () => { a.ok(R.calc(N({ out: "07:00" })).err); a.ok(R.calc(N({ wake: "08:00" })).err); a.ok(R.calc(N({ onset: 240, waso: 240 })).err); a.ok(R.calc(N({ out: "" })).err); });
t("genomsnitt kräver tre nätter", () => { a.equal(R.summary(R.range(week({}, 2), "2026-03-10", 7)), null); a.equal(R.summary(R.range(week({}, 3), "2026-03-10", 7)).eff, 75); });
t("förslag kräver fem nätter", () => a.equal(R.proposal(week({}, 4), S, "2026-03-10").kind, "wait"));
t("mycket vakentid ger 15 minuter senare", () => a.deepEqual(R.proposal(week(), S, "2026-03-10"), { kind: "later", bed: "23:15", eff: 75 }));
t("aldrig mer än 30 minuter på en gång", () => a.equal(R.proposal(week({ out: "01:00", onset: 90 }), S, "2026-03-10").bed, "23:30"));
t("aldrig under 6,5 timme", () => a.equal(R.proposal(week({ out: "00:30" }), { ...S, bed: "00:30" }, "2026-03-10").kind, "floor"));
t("vilar en vecka efter ändring", () => { a.equal(R.proposal(week(), { ...S, changed: "2026-03-08" }, "2026-03-10").kind, "settle"); a.equal(R.proposal(week(), { ...S, changed: "2026-03-03" }, "2026-03-10").kind, "later"); });
t("väntar vid sömntabletter", () => a.equal(R.proposal(week({ med: "tablett" }), S, "2026-03-10").kind, "pill"));
t("samlad sömn ger mer tid", () => a.equal(R.proposal(week({ onset: 10, waso: 0, wake: "07:00" }), S, "2026-03-10").bed, "22:45"));
t("benen flaggas bara när rörelse hjälper", () => { a.equal(R.legs(week({ body: "ben", ease: true }, 3), "2026-03-10"), true); a.equal(R.legs(week({ body: "ben", ease: false }), "2026-03-10"), false); a.equal(R.legs(week({ body: "varv" }), "2026-03-10"), false); });
t("benen räknas även bland flera svar", () => { a.equal(R.legs(week({ body: ["varv", "ben"], ease: true }, 3), "2026-03-10"), true); a.equal(R.legs(week({ body: ["varv", "kropp"], ease: true }), "2026-03-10"), false); });
t("Min kväll frågar en sak i taget", () => {
  const e = (since, o = {}) => ({ steps: [{ t: "a", on: false }, { t: "b", on: true, since, ...o }, { t: "", on: false }], snooze: null }), T = "2026-03-20";
  a.equal(R.eveAsk(e("2026-03-19"), T), null); a.deepEqual(R.eveAsk(e("2026-03-17"), T), { kind: "next", i: 0 }); a.deepEqual(R.eveAsk(e("2026-03-06"), T), { kind: "keep", i: 1 });
  a.equal(R.eveAsk(e("2026-03-06", { kept: true }), T).kind, "next"); a.equal(R.eveAsk({ ...e("2026-03-06"), snooze: "2026-03-22" }, T), null);
});
t("kort natt ger råd om bilkörning", () => a.match(R.tip({ "2026-03-10": N({ onset: 180 }) }, "2026-03-10")[1], /bil/));
t("kvällens natt hör till morgondagen", () => { a.equal(R.nightKey(new Date(2026, 2, 9, 23)), "2026-03-10"); a.equal(R.nightKey(new Date(2026, 2, 10, 3)), "2026-03-10"); });
t("fem timmars insomning och ingen sömn alls", () => { a.equal(R.calc(N({ out: "23:30", onset: 300, waso: 0 })).sleep, 120); a.equal(R.calc(N({ out: "23:00", onset: 480, waso: 0, wake: "07:00" })).sleep, 0); });
const G = require("../guides.js");
t("kroppsscanningen håller ungefär vald längd", () => { for (const k in G.SCAN) for (const m of G.LENGTHS) for (const r of [.65, .8, .95]) {
  const b = G.build(k, m, r), s = b.reduce((x, y) => x + y[1] + y[0].length / (14 * r), 0) / 60; a.ok(Math.abs(s - m) < .6, `${k} ${m} ${r}: ${s}`); a.ok(b.every(x => x[1] >= 5 && x[1] <= 100), `${k} ${m} ${JSON.stringify(b.map(x => x[1]))}`);
  b.forEach((x, i) => { if (/Håll\.$/.test(x[0])) a.match(b[i + 1][0], /släpp/i); }); } });
