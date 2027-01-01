# Macrotracker

Scan de barcode van een product, voeg het toe aan een maaltijd en zie je calorieën, eiwitten, koolhydraten en vetten per dag en per week. Een webapp in het Nederlands, zonder account, voor iPhone en Android.

Dranken worden bij het scannen herkend en in cl gelogd. Gewoon eten zoals een banaan, een ei of een boterham log je per stuk. Onder Instellingen stel je zelf de kleuren samen en laat je je dagdoelen berekenen op basis van gewicht, grootte, leeftijd en sport (Mifflin-St Jeor en MET-waarden).

## Op GitHub zetten

1. Zet alle bestanden in een GitHub-repository, op de branch `main`. Met een gratis account moet de repository publiek zijn.
2. Ga naar **Settings → Pages**, kies **Deploy from a branch**, dan `main` en `/ (root)`.
3. Na een paar minuten staat de app op `https://<gebruikersnaam>.github.io/<repository>/`.
4. Open dat adres op je gsm en zet de app op je beginscherm: in Safari via Deel, in Chrome via het menu.

Er is geen buildstap: wat in de repository staat, is de app.

## Je gegevens

Alles staat enkel in de browser van je toestel, niet op GitHub. Maak via Instellingen af en toe een back-up. Naar Open Food Facts gaat enkel de barcode of je zoekterm, ook terwijl je typt. De fotootjes bij suggesties komen van daar.

## Lokaal draaien en testen

```bash
python3 -m http.server 8123
```

De app staat dan op `http://localhost:8123/`, de tests op `http://localhost:8123/tests/`.

## Bronnen

- Productgegevens: [Open Food Facts](https://world.openfoodfacts.org), licentie ODbL. Vrijwilligers vullen ze in, dus controleer bij twijfel het etiket.
- Gewoon eten per stuk (`js/basis.js`): [USDA FoodData Central](https://fdc.nal.usda.gov), afgerond.
- Barcodelezer: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) 3.1.9, MIT-licentie, meegeleverd in `vendor/zxing`.
