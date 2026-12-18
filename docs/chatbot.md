# Chat-Assistent – Architektur-Entscheidung und Anleitung

## Ausgangslage

Die Website ist ein **statischer Export** auf GitHub Pages: Es gibt keinen eigenen Server, keine API-Routen. Ein KI-Schlüssel darf deshalb **nie im Website-Code** stehen – jeder Besucher könnte ihn auslesen und auf Ihre Kosten nutzen.

## Entscheidung

**Stufe 1 (jetzt aktiv): regelbasierter Assistent im Browser.**
- Läuft komplett auf dem Gerät des Besuchers. Kein Konto, keine Kosten, **keine Daten gehen an Dritte**, keine Änderung der Datenschutzerklärung nötig.
- Antworten stammen aus `src/config/services.ts`, `src/config/company.ts` und der Ablauf-Sektion. Ändern Sie dort etwas, ändert sich der Assistent automatisch mit.
- Erfindet nichts: Preise, Termine, Öffnungszeiten und genaue Einsatzradien werden nie genannt, sondern an Kontaktformular/Telefon verwiesen. Leistungen, die nicht aufgeführt sind (Elektro, Sanitär, Parkett …), werden als „nicht im Angebot“ beantwortet.
- Nachteil: Er versteht nur Fragen zu den hinterlegten Themen; bei allem anderen sagt er ehrlich „dazu habe ich keine gesicherte Information“ und bietet Kontakt an.

**Stufe 2 (vorbereitet, aus): KI-Antworten über einen kleinen Vermittler.**
- Ordner `worker/`: ein Cloudflare Worker, der den Anthropic-Schlüssel als Secret hält. Der Browser schickt Fragen an den Worker, der Worker fragt Claude.
- Schutzmaßnahmen im Worker: nur Ihre Domain darf anfragen (Origin-Prüfung), Längenbegrenzung, höchstens 20 Anfragen pro Besucher/10 Min., begrenzte Antwortlänge, Systemanweisung „keine Preise/Termine/Leistungen erfinden“.
- Fällt der Worker aus, antwortet der Assistent automatisch wieder regelbasiert.

| | Regelbasiert (Stufe 1) | KI über Worker (Stufe 2) |
|---|---|---|
| Kosten | 0 € | Anthropic: pro Nachricht (bei kleiner Seite meist wenige €/Monat); Cloudflare Worker kostenlos im Free-Tarif |
| Konten nötig | keine | Cloudflare + Anthropic (mit Guthaben) |
| Datenschutz | keine Übermittlung | Eingaben gehen an Cloudflare und Anthropic (USA) → Datenschutzerklärung ergänzen |
| Antwortqualität | exakt, aber nur bekannte Themen | versteht freie Fragen, kann sich aber ungenau ausdrücken |
| Risiko | gering | Missbrauch/Kosten (deshalb Limits + Ausgabenlimit), fehlerhafte Antworten möglich |

## Was gebaut wurde

| Datei | Zweck |
|---|---|
| `src/components/chatbot/Chatbot.tsx` | Widget (Button unten rechts, Fenster auf Klick) |
| `src/lib/chatbot/rules.ts` | Regelbasierte Antworten (Stichworterkennung) |
| `src/lib/chatbot/provider.ts` | Wählt Regelbot oder Worker, Rückfall bei Fehler |
| `src/lib/chatbot/types.ts` | Gemeinsame Typen |
| `worker/index.js`, `worker/wrangler.toml` | Optionaler KI-Vermittler |
| `src/app/layout.tsx` | bindet das Widget auf allen Seiten ein |
| `src/components/home/ProcessSection.tsx` | nur `steps` exportiert (Ablauftext wird wiederverwendet) |
| `src/components/layout/Footer.tsx` | rechts etwas Luft, damit der Button „Impressum/Datenschutz“ nicht verdeckt |
| `.github/workflows/deploy.yml` | reicht optional die Worker-Adresse an den Build weiter |

Bedienung/Design: dezenter runder Button, Fenster ohne Hintergrund-Schleier (Scrollen bleibt frei), Hell/Dunkel über die Design-Tokens, Animation entfällt bei `prefers-reduced-motion`, Bedienung per Tastatur (Tab, Enter, **Esc** schließt und gibt den Fokus zurück), Mobil mit sicherem Abstand zum Rand und 16-px-Eingabefeld (kein Zoom auf iPhones).

## Stufe 2 einschalten – Schritte, die nur Sie erledigen können

1. **Anthropic-Konto**: console.anthropic.com → Konto anlegen, Zahlungsmittel/Guthaben hinterlegen, unter *Limits* ein **monatliches Ausgabenlimit** setzen (z. B. 5 €), **API-Schlüssel** erzeugen. Schlüssel niemals in Chat, Mail oder Code kopieren.
2. **Cloudflare-Konto** (kostenlos): dash.cloudflare.com.
3. **Worker veröffentlichen** (einmalig, Eingabeaufforderung im Ordner `worker/`):
   ```powershell
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler deploy
   ```
   Beim zweiten Befehl fügen Sie den Schlüssel ein (er wird nicht angezeigt). Der dritte Befehl gibt eine Adresse aus, z. B. `https://mt-chatbot-proxy.<name>.workers.dev`.
4. **Rate-Limit-Regel** im Cloudflare-Dashboard (Sicherheit → WAF → Rate limiting rules) für diese Adresse, z. B. 30 Anfragen/Minute pro IP.
5. **Adresse im Build hinterlegen**: GitHub → Repository → *Settings → Secrets and variables → Actions → Variables* → neue Variable `CHATBOT_API_URL` mit der Worker-Adresse. Danach auf `main` pushen (oder den Workflow manuell starten).
6. **Datenschutzerklärung ergänzen** (siehe unten) – *bevor* Schritt 5 live geht.
7. **Wartung**: Ändern sich Leistungen oder Kontaktdaten, in `worker/index.js` den Text `SYSTEM_PROMPT` mitpflegen und mit `npx wrangler deploy` neu veröffentlichen.

Ausschalten: Variable `CHATBOT_API_URL` löschen und neu deployen – der regelbasierte Assistent übernimmt wieder.

## Datenschutz

**Stufe 1:** Keine Änderung nötig; der Assistent speichert nichts und überträgt nichts (das steht auch im Widget).

**Stufe 2:** Die bestehende `src/app/datenschutz/page.tsx` wurde **nicht** verändert. Vorschlag für einen neuen Abschnitt – bitte rechtlich prüfen lassen (z. B. durch Ihren Datenschutzbeauftragten/Anwalt bzw. einen Generator); Auftragsverarbeitungsverträge (DPA) mit Anthropic und Cloudflare sind abzuschließen bzw. in deren Konten zu akzeptieren:

> **Chat-Assistent**
> Auf unserer Website können Sie einen automatischen Chat-Assistenten nutzen. Wenn Sie dort eine Frage eingeben, wird Ihre Nachricht zusammen mit dem bisherigen Gesprächsverlauf zur Beantwortung an unseren technischen Vermittler (Cloudflare, Inc., USA) und von dort an einen KI-Dienst (Anthropic PBC, USA) übermittelt. Dabei werden technisch bedingt Ihre IP-Adresse sowie Zeitpunkt der Anfrage verarbeitet. Wir speichern die Gesprächsinhalte nicht dauerhaft; die Anbieter können Daten nach ihren eigenen Bedingungen kurzzeitig verarbeiten. Bitte geben Sie im Chat keine personenbezogenen Daten ein.
> Rechtsgrundlage ist unser berechtigtes Interesse an einer effizienten Beantwortung von Besucherfragen (Art. 6 Abs. 1 lit. f DSGVO) bzw., soweit Sie uns im Chat eine Vertragsanfrage stellen, Art. 6 Abs. 1 lit. b DSGVO. Die Übermittlung in die USA erfolgt auf Grundlage von Standardvertragsklauseln bzw. des EU-US Data Privacy Framework, soweit der Anbieter zertifiziert ist.
> Die Nutzung des Chats ist freiwillig; Alternativ erreichen Sie uns telefonisch oder über das Kontaktformular.

Im Widget erscheint bei Stufe 2 automatisch der Hinweis auf die externe Übertragung samt Link zur Datenschutzerklärung.

## Bekannte Punkte / Folgeaufgaben

- Die Spracherkennung der Stufe 1 ist stichwortbasiert; neue Formulierungen von Besuchern lassen sich in `src/lib/chatbot/rules.ts` (Listen `intents` und `serviceKeywords`) ergänzen.
- Auf sehr schmalen Handys (375 px) hat die Seite bereits unabhängig vom Chat eine kleine horizontale Überbreite (ca. 16–30 px, verursacht durch Kennzahl-Karten ohne Umbruch). Das ist nicht Teil dieser Änderung, kann aber Fixiertes (auch den Chat-Button) leicht verschieben.
