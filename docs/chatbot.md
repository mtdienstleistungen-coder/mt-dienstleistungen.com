# Chat-Assistent – Architektur-Entscheidung und Anleitung

Gilt für die aktuelle statische Seite (`index.html`, reines HTML/CSS/JS, Hosting auf GitHub Pages, kein Server).

## Ausgangslage

Es gibt keinen eigenen Server. Ein KI-Schlüssel darf deshalb **nie im Website-Code** stehen – jeder Besucher könnte ihn auslesen und auf Ihre Kosten nutzen.

## Entscheidung

**Stufe 1 (aktiv): regelbasierter Assistent im Browser.**
- Läuft komplett auf dem Gerät des Besuchers: kein Konto, keine Kosten, **keine Daten gehen an Dritte**, keine Änderung der Datenschutzerklärung nötig.
- Antworten stammen aus den Inhalten der Seite: Leistungsdetails (`window.MT_DETAILS` in `index.html`), Ablauf-Schritte aus dem Abschnitt „Ablauf“, Kontaktdaten und Abo-Ankündigung (Block `CONFIG` bzw. Texte in `chatbot/chatbot.js`).
- Erfindet nichts: Preise, Termine, Öffnungszeiten und genaue Einsatzradien werden nie genannt, sondern an Telefon/E-Mail verwiesen. Nicht aufgeführte Leistungen (Elektro, Sanitär, Parkett …) werden als „nicht im Angebot“ beantwortet.
- Nachteil: Er versteht nur Fragen zu den hinterlegten Themen; sonst sagt er ehrlich „dazu habe ich keine gesicherte Information“ und bietet Kontakt an.

**Stufe 2 (vorbereitet, aus): KI-Antworten über einen kleinen Vermittler.**
- Ordner `worker/`: ein Cloudflare Worker, der den Anthropic-Schlüssel als Secret hält. Der Browser schickt Fragen an den Worker, der Worker fragt Claude.
- Schutz im Worker: nur Ihre Domain darf anfragen (Origin-Prüfung), Längenbegrenzung, höchstens 20 Anfragen pro Besucher/10 Min., begrenzte Antwortlänge, Systemanweisung „keine Preise/Termine/Leistungen erfinden“.
- Fällt der Worker aus, antwortet der Assistent automatisch wieder regelbasiert.

| | Regelbasiert (Stufe 1) | KI über Worker (Stufe 2) |
|---|---|---|
| Kosten | 0 € | Anthropic: pro Nachricht (bei kleiner Seite meist wenige €/Monat); Cloudflare Worker im Free-Tarif kostenlos |
| Konten nötig | keine | Cloudflare + Anthropic (mit Guthaben) |
| Datenschutz | keine Übermittlung | Eingaben gehen an Cloudflare und Anthropic (USA) → Datenschutzerklärung ergänzen |
| Antwortqualität | exakt, aber nur bekannte Themen | versteht freie Fragen, kann sich aber ungenau ausdrücken |
| Risiko | gering | Missbrauch/Kosten (deshalb Limits + Ausgabenlimit), fehlerhafte Antworten möglich |

## Dateien

| Datei | Zweck |
|---|---|
| `chatbot/chatbot.js` | Widget + Regelbot + optionale Anbindung an den Worker (Einstellungen oben im Block `CONFIG`) |
| `chatbot/chatbot.css` | Aussehen (nutzt die Farben/Schriften der Seite) |
| `index.html` | bindet die zwei Dateien ein (je eine Zeile) und macht die Leistungsdetails als `window.MT_DETAILS` verfügbar |
| `worker/index.js`, `worker/wrangler.toml` | Optionaler KI-Vermittler |

Bedienung: dezenter runder Button unten rechts, Fenster nur auf Klick, ohne Hintergrund-Schleier (Scrollen bleibt frei), Esc schließt, Tastatur-bedienbar, `prefers-reduced-motion` wird über die Regel der Seite beachtet, mobil mit 16-px-Eingabefeld. Das Fenster liegt unter den Seiten-Dialogen (Abo-Hinweis, Leistungsdetails). Der Seitenfuß hat rechts etwas Abstand, damit „Impressum/Datenschutz“ nicht verdeckt wird.

**Pflege:** Ändern sich Kontaktdaten, Adresse oder Abo-Angaben, `CONFIG` bzw. die Texte in `chatbot/chatbot.js` mit anpassen. Leistungstexte und Ablauf werden automatisch aus der Seite gelesen.

## Anfrage vorbereiten und WhatsApp

- Im Chat führt der Button „Anfrage vorbereiten“ (oder ein Satz wie „Ich möchte eine Anfrage stellen“) durch vier kurze Fragen: Leistung, Ort, Beschreibung, Name (optional). Am Ende entsteht eine fertige Nachricht mit Vorschau.
- Mit „Per E-Mail senden“ öffnet sich die E-Mail-App des Besuchers mit fertigem Betreff und Text an Ihre Adresse, mit „Per WhatsApp senden“ ein Chat mit Ihrer Nummer. Der Besucher kann den Text noch ändern und sendet selbst ab.
- **Datenschutz:** Die Angaben bleiben auf dem Gerät des Besuchers, bis er selbst sendet. Sie gehen nie an einen Server der Seite und auch bei Stufe 2 (KI) nie an den Vermittler. Die Nachricht, die der Besucher dann selbst an Sie schickt, ist eine normale E-Mail/WhatsApp-Nachricht an Sie; WhatsApp gehört zu Meta – wer das nicht möchte, nutzt E-Mail oder Telefon.
- **WhatsApp-Nummer:** `CONFIG.whatsapp` in `chatbot/chatbot.js` (Format ohne „+“, z. B. `4915901055517`). Leer lassen = kein WhatsApp-Button. Die Nummer muss bei WhatsApp angemeldet sein; am besten mit dem eigenen Handy testen. Für Geschäftsnutzung empfiehlt sich die kostenlose App „WhatsApp Business“.

## Wichtig: Kontaktformular

Das Formular in `index.html` verschickt aktuell **nichts**: Beim Absenden erscheint nur der Text „Vorschau: … wird noch nichts verschickt“. Der Chat verweist deshalb auf **Telefon und E-Mail** (Schalter `CONFIG.formWorks = false`). Sobald das Formular wirklich sendet, den Schalter auf `true` setzen.

## Stufe 2 einschalten – Schritte, die nur Sie erledigen können

1. **Anthropic-Konto**: console.anthropic.com → Konto, Guthaben, unter *Limits* ein **monatliches Ausgabenlimit** (z. B. 5 €), **API-Schlüssel** erzeugen. Schlüssel nie in Chat, Mail oder Code kopieren.
2. **Cloudflare-Konto** (kostenlos): dash.cloudflare.com.
3. **Worker veröffentlichen** (einmalig, Eingabeaufforderung im Ordner `worker/`):
   ```powershell
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler deploy
   ```
   Der dritte Befehl gibt eine Adresse aus, z. B. `https://mt-chatbot-proxy.<name>.workers.dev`.
4. **Rate-Limit-Regel** im Cloudflare-Dashboard (Sicherheit → WAF → Rate limiting rules), z. B. 30 Anfragen/Minute pro IP.
5. **Datenschutzerklärung ergänzen** (siehe unten) – *bevor* Schritt 6 live geht.
6. **Adresse eintragen**: in `chatbot/chatbot.js` bei `apiUrl` die Worker-Adresse einfügen, committen und auf `main` pushen.
7. **Wartung:** Ändern sich Leistungen/Kontaktdaten, auch den Text `SYSTEM_PROMPT` in `worker/index.js` anpassen und mit `npx wrangler deploy` neu veröffentlichen.

Ausschalten: `apiUrl` wieder leer lassen, pushen – der Regelbot übernimmt.

## Datenschutz

**Stufe 1:** Keine Änderung nötig; der Assistent speichert nichts und überträgt nichts (steht auch im Widget).

**Stufe 2:** `datenschutz.html` wurde **nicht** verändert. Vorschlag für einen neuen Abschnitt – bitte rechtlich prüfen lassen; Auftragsverarbeitungsverträge (DPA) mit Anthropic und Cloudflare abschließen bzw. in den Konten akzeptieren:

> **Chat-Assistent**
> Auf unserer Website können Sie einen automatischen KI-Chat-Assistenten nutzen. Wenn Sie dort eine Frage eingeben, wird Ihre Nachricht zusammen mit dem bisherigen Gesprächsverlauf zur Beantwortung an unseren technischen Vermittler (Cloudflare, Inc., USA) und von dort an einen KI-Dienst (Anthropic PBC, USA) übermittelt. Dabei werden technisch bedingt Ihre IP-Adresse sowie der Zeitpunkt der Anfrage verarbeitet. Wir speichern die Gesprächsinhalte nicht dauerhaft; die Anbieter können Daten nach ihren eigenen Bedingungen kurzzeitig verarbeiten. Bitte geben Sie im Chat keine personenbezogenen Daten ein.
> Rechtsgrundlage ist unser berechtigtes Interesse an einer effizienten Beantwortung von Besucherfragen (Art. 6 Abs. 1 lit. f DSGVO) bzw., soweit Sie uns im Chat eine Vertragsanfrage stellen, Art. 6 Abs. 1 lit. b DSGVO. Die Übermittlung in die USA erfolgt auf Grundlage von Standardvertragsklauseln bzw. des EU-US Data Privacy Framework, soweit der Anbieter zertifiziert ist.
> Die Nutzung des Chats ist freiwillig; alternativ erreichen Sie uns telefonisch oder per E-Mail.

Im Widget erscheint bei Stufe 2 automatisch der Hinweis auf die externe Übertragung samt Link zur Datenschutzerklärung. Bei Stufe 2 außerdem prüfen lassen, ob die Kennzeichnung als KI (hier: „KI-Assistent“) ausreicht.

## Rechtliches (unabhängig vom Chat)

Die Leistungstexte (u. a. Hinweise zu Parkett, Winterdienst, Silikonfugen „soweit zulässig“) sollten mit der Handwerkskammer und der Gewerbeanmeldung abgeglichen sein. Der Chat gibt sie wortgleich wieder.
