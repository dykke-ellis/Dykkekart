# Dykkekart

Kart over vrak og dykkeplasser i Norge, for mobil. Kart og dybdedata © Kartverket. Vrakdata fra kartet «Vrakdykking i Norge».

- `index.html`, `app.css`, `app.js`: selve appen (Leaflet fra cdnjs).
- `vrak.json`: 1 855 plasser, laget fra KML-filen. Felter: id, navn, type, lat, lon, landsdel, årstall, dybde, beskrivelse, bilde.
- `dp.json`: 745 dykkeplasser fra Dykkepedia (navn, posisjon, type, landsdel, faktafelt, og id-en til vraket den er slått sammen med). Artikkelteksten hentes fra dykkepedia.com når en plass åpnes.
- Egne plasser og stjerner lagres i nettleseren på telefonen (localStorage).

Ikke til navigasjon.
