# Plan: inschrijvingen van vorige jaren

Nog niet gebouwd. Te doen na het evenement van 18 april 2027, en voordat de inschrijving voor 2028 opengaat.

## Idee

- `registrations` bevat alleen de inschrijvingen van dit jaar. Zo is meteen te zien wie er meedoet.
- Een tweede tabel bevat de deelnemers van alle vorige jaren. Daarmee kunnen we later het formulier alvast invullen
  voor wie weer meedoet.

## Direct na elk evenement

1. Exporteer de betalingen voor de penningmeester, ook de overboekingen. Die moeten zeven jaar bewaard blijven voor de
   Belastingdienst. Mollie kent alleen de online betalingen.
2. Controleer of alle terugbetalingen klaar zijn.
3. Verplaats de deelnemers naar de tabel met vorige jaren.
4. Verwijder de rest.

| Bewaren | Verwijderen |
| --- | --- |
| Jaar, naam en contactgegevens | Betaalgegevens en betaallinks |
| Alle gegevens van de motorfiets | Noodnummer en passagiers |
| | Opmerkingen en notities |
| | Iedereen die is afgemeld of niet heeft meegedaan |

Verwijder gegevens ook zeven jaar na iemands laatste deelname. Dat staat in de privacyverklaring (`nl/privacy.md`).

Zolang dit niet is gebouwd, doen we het met de hand.

## Hoe we het willen bouwen

- Een opdracht die we zelf uitvoeren, met het jaar erbij. Niet automatisch als `EVENT_DATE` verandert: dan kan een
  typefout de hele lijst leegmaken.
- De opdracht weigert als het evenement nog niet is geweest, en laat eerst zien hoeveel mensen worden verplaatst en
  verwijderd.

## Nog te beslissen

- Verwijderen we ook wie nooit heeft betaald? Voorstel: ja.
- Mogen de organisatoren de tabel met vorige jaren aanpassen, of alleen bekijken?
