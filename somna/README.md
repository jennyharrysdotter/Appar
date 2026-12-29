# Somna

Sömndagbok, lugnt nattläge och veckoöversikt. En fristående webbapp utan byggsteg och utan AI-funktioner: alla råd kommer från fasta regler.

## Filer
- `rules.js` – alla regler, utan skärm och lagring
- `app.js` – vyer, lagring, klocka, nattläge
- `guides.js` – kroppsscanningarnas texter och längder
- `tests/` – `node --test somna/tests/rules.test.js` och `python3 somna/tests/run.py` (Playwright, påhittade data)

Vid ny version: höj `CACHE` i `sw.js` och versionen under Mer.

## Data
- Allt ligger i telefonens webbläsare under `somna_db`. Inga hälsouppgifter får läggas i repot.
- `somna_gh` är klockkopplingen. Med `src: "minform"` läses adress och nyckel från Min Forms `minform_gh`, som är originalet. Nyckeln kopieras inte och följer inte med i säkerhetskopian.
- Klockdata kommer från samma Google Apps Script som Min Form använder (`google-health/Kod.gs` i Min-form, `days[datum].sleepMin` och `sl.awake`). Somna ändrar aldrig något i Min Form.
- Klockan hämtas när appen öppnas eller nattläget lämnas, om tre timmar har gått, eller en halvtimme om nattens sömn saknas efter kl. 05. Aldrig i nattläget eller när appen är stängd.
- Återställning: Mer → Läs in en kopia.

## Regler
1. En natt sparas under datumet för morgonen. Den egna uppskattningen gäller, klockan är en jämförelse.
   Insomningen fylls i som klockslag och sparas som `onset`, minuter från släckt lampa. Ingen sömn alls sparas som `onset` = hela tiden i sängen. De senaste 14 nätterna kan fyllas i i efterhand.
2. Inga sömnbetyg per natt. Genomsnitt visas från tre nätter.
3. Nattläget visar ingen klocka, ingen statistik och högst tre val.
4. Är sömntablett markerad för kvällen uppmanas användaren att stanna i sängen i stället för att gå upp.
5. Sovtiden ändras bara efter godkännande, tidigast en vecka efter förra ändringen och efter minst fem nätter på sju dagar. Under 80 % sömn i sängen: senare läggtid, högst 30 minuter åt gången, aldrig under 6,5 timme. Minst 90 %: 15 minuter mer. Gränserna är försiktiga val för appen, inte ett kliniskt protokoll.
6. Inget förslag vid tre eller fler nätter med sömntablett. Dagsömnighet, vissa sjukdomar eller riskfylld körning stoppar kortare tid i sängen.
7. Appen ger aldrig råd om dos eller nedtrappning.
8. `body` är en lista och kan ha flera svar, "lugn" utesluter de andra. Pirr i benen som släpper vid rörelse minst tre nätter på två veckor ger en upplysning, ingen diagnos.
9. Min kväll har högst tre steg och visas från klockan 19. Ett steg är på från början. Nästa erbjuds efter tre dagar, och efter två veckor frågar appen om steget är skönt att behålla. Inga bockar, sviter eller påminnelser. Markerad sömntablett tar bort förslaget om spikmattan på natten.
10. Kroppsscanningen har tre varianter och tre längder. Kortare längd tar bort rader, pauserna räknas fram. Ingen musik.
