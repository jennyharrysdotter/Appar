// Kroppsscanningar i olika varianter och längd. Bara text och tystnad.
// Varje rad: [text, kortaste längd i minuter där raden är med, "håll" = kort paus medan man spänner].
(function (root) {
  "use strict";
  const END = ["Nu blir det tyst. Du kan ligga kvar så länge du vill.", 5];
  const SCAN = {
    upp: { name: "Från fötterna och upp", about: "Den klassiska, del för del", rows: [
      ["Lägg dig så skönt det går. Du behöver inte göra det här rätt.", 5],
      ["Vill du röra på dig, så gör det. Följ med igen när du vill.", 10],
      ["Känn fötterna mot underlaget.", 5], ["Tårna. Hålfoten. Hälarna.", 20],
      ["Gå vidare upp genom vaderna och knäna.", 5], ["Låt låren sjunka.", 10],
      ["Höfterna. Känn tyngden där.", 5], ["Har tankarna vandrat iväg är det helt i sin ordning. Kom tillbaka till tyngden.", 20],
      ["Magen. Låt den röra sig som den vill.", 5], ["Ryggen, nerifrån och hela vägen upp mellan skulderbladen.", 10],
      ["Bröstkorgen. Den lyfts och sänks av sig själv.", 10], ["Händerna. Fingrarna får vara stilla, eller inte.", 5],
      ["Underarmarna. Armbågarna. Överarmarna.", 20], ["Axlarna. Låt dem sjunka bort från öronen.", 5],
      ["Nacken och halsen.", 10], ["Käken. Låt det bli ett litet glapp mellan tänderna.", 5],
      ["Tungan vilar. Kinderna är mjuka.", 20], ["Pannan får vara slät.", 10],
      ["Pirrar det någonstans får det pirra. Du behöver inte leta efter det.", 10],
      ["Känn hela kroppen på en gång, som en enda tyngd.", 5], ["Det finns inget mer att gå igenom.", 20], END] },
    tyngd: { name: "Tyngd och underlag", about: "När kroppen pirrar", rows: [
      ["Här behöver du inte känna inåt. Bara märka var kroppen möter underlaget.", 5],
      ["Pirrar det, låt det hålla på för sig självt.", 5], ["Hälarna. Var vilar de?", 5],
      ["Baksidan av benen.", 10], ["Underlaget håller. Du behöver inte hjälpa till.", 5],
      ["Höfterna. Den tyngsta delen.", 5], ["Märk täcket eller luften mot huden.", 20],
      ["Ryggen. Var rör den vid underlaget, och var finns ett mellanrum?", 5], ["Händerna. Känn vad de vilar mot.", 10],
      ["Lyssna utåt en stund. Det ljud som är längst bort.", 20], ["Och det som är närmast.", 20],
      ["Huvudet. Låt underlaget bära hela vikten.", 5], ["Andas ut, och bli en aning tyngre.", 10],
      ["Är pirret kvar gör det inget. Underlaget är också kvar.", 10],
      ["Börja om från hälarna, i din egen takt.", 20], ["Hela kroppen är buren.", 5], END] },
    spann: { name: "Spänn och släpp", about: "När du är rastlös och behöver göra något", rows: [
      ["Nu får kroppen använda sin energi. Spänn bara lätt, och hoppa över det som gör ont.", 5],
      ["Knyt händerna. Håll.", 5, "håll"], ["Och släpp.", 5],
      ["Pressa armarna lätt mot underlaget. Håll.", 10, "håll"], ["Släpp. Låt dem ligga där de hamnar.", 10],
      ["Dra upp axlarna mot öronen. Håll.", 5, "håll"], ["Och släpp ner dem.", 5],
      ["Knip ihop ögonen och rynka på näsan. Håll.", 5, "håll"], ["Släpp. Låt ansiktet bli slätt.", 5],
      ["Pressa tungan lätt mot gommen. Håll.", 20, "håll"], ["Och släpp. Käken får hänga.", 20],
      ["Spänn magen lite. Håll.", 10, "håll"], ["Släpp. Låt andningen sköta sig själv.", 10],
      ["Spänn låren. Håll.", 5, "håll"], ["Och släpp. Känn skillnaden.", 5],
      ["Dra tårna försiktigt mot dig. Håll.", 10, "håll"], ["Och släpp.", 10],
      ["En gång till, med händerna. Knyt. Håll.", 20, "håll"], ["Och släpp.", 20],
      ["Axlarna en gång till. Upp. Håll.", 20, "håll"], ["Och släpp.", 20],
      ["Nu behöver du inte spänna något mer.", 5], ["Känn hur det är att inte hålla i någonting.", 10], END] }
  };
  // Pauserna anpassas så att talet och tystnaden tillsammans blir ungefär `min` minuter.
  function build(type, min, rate) {
    const rows = SCAN[type].rows.filter(r => r[1] <= min), talk = rows.reduce((s, r) => s + r[0].length / (14 * rate), 0);
    const fixed = r => r === END ? 6 : r[2] ? 5 : 0, free = rows.filter(r => !fixed(r)).length;
    const pause = Math.max(5, (min * 60 - talk - rows.reduce((s, r) => s + fixed(r), 0)) / free);
    return rows.map(r => [r[0], fixed(r) || Math.round(pause)]);
  }
  const api = { SCAN, build, LENGTHS: [5, 10, 20] };
  if (typeof module !== "undefined") module.exports = api; else root.Guides = api;
})(this);
