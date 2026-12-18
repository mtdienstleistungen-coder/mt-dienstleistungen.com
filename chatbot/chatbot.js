/*
 * Chat-Assistent für MT Dienstleistungen (reines JavaScript, kein Build nötig).
 *
 * Standard: regelbasierter Assistent direkt im Browser – keine Eingabe verlässt
 * das Gerät. Antworten stammen aus den Inhalten der Seite (Leistungsdetails
 * `window.MT_DETAILS`, Ablauf-Schritte, Kontaktdaten unten). Es werden keine
 * Preise, Termine oder Leistungen erfunden.
 *
 * Optional: Trägt man unter CONFIG.apiUrl die Adresse des KI-Vermittlers
 * (Ordner worker/, siehe docs/chatbot.md) ein, werden Fragen an diesen
 * gesendet. Bei einem Fehler antwortet automatisch wieder der Regelbot.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // EINSTELLUNGEN – hier bei Änderungen anpassen
  // ---------------------------------------------------------------------------
  var CONFIG = {
    // Leer lassen = regelbasierter Assistent (keine Datenübertragung).
    // Mit Adresse des Workers (z. B. "https://mt-chatbot-proxy.xyz.workers.dev")
    // = KI-Antworten. VORHER Datenschutzerklärung ergänzen (docs/chatbot.md).
    apiUrl: "",

    company: "MT Dienstleistungen",
    person: "Markus Fres",
    city: "Paderborn",
    region: "Paderborn und Umgebung",
    street: "Auf der Sühle 12",
    zip: "33102",
    phone: "+4915901055517",
    phoneDisplay: "0159 01055517",
    email: "mtdienstleistungen@outlook.de",
    // WhatsApp-Nummer im internationalen Format ohne "+" und Leerzeichen.
    // Leer lassen = kein WhatsApp-Button. Die Nummer muss bei WhatsApp angemeldet sein.
    whatsapp: "4915901055517",
    foundedYear: "2026",
    objects: "15",

    // Solange das Kontaktformular auf der Seite nichts versendet, wird im Chat
    // auf Telefon und E-Mail verwiesen. Auf true setzen, sobald es funktioniert.
    formWorks: false
  };

  var MAX_INPUT = 500;
  var MAX_TURNS = 10;
  var TIMEOUT_MS = 20000;

  // ---------------------------------------------------------------------------
  // Hilfsfunktionen
  // ---------------------------------------------------------------------------

  /** Vereinheitlicht Eingaben (Kleinschreibung, Umlaute, ae/oe/ue). */
  function normalize(input) {
    return String(input)
      .toLowerCase()
      .replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss")
      .replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hasKeyword(text, keyword) {
    var key = normalize(keyword);
    if (key.length <= 3) return new RegExp("(^| )" + key + "( |$)").test(text);
    return text.indexOf(key) !== -1;
  }

  function countHits(text, keywords) {
    var n = 0;
    for (var i = 0; i < keywords.length; i++) if (hasKeyword(text, keywords[i])) n++;
    return n;
  }

  // ---------------------------------------------------------------------------
  // Wissen aus der Seite
  // ---------------------------------------------------------------------------

  /** Leistungen: bevorzugt die Details der Seite, sonst die Karten im HTML. */
  function getServices() {
    var details = window.MT_DETAILS;
    if (details && typeof details === "object") {
      return Object.keys(details).map(function (key) {
        var d = details[key] || {};
        return { key: key, title: d.title || key, intro: d.intro || "", items: d.items || [], note: d.note || "" };
      });
    }
    var cards = document.querySelectorAll(".svc:not(.cta)");
    return Array.prototype.map.call(cards, function (card) {
      var h = card.querySelector("h3"), p = card.querySelector("p");
      var title = h ? h.textContent : "";
      return { key: title, title: title, intro: p ? p.textContent : "", items: [], note: "" };
    });
  }

  /** Ablauf-Schritte direkt aus dem Abschnitt „Ablauf“ der Seite. */
  function getSteps() {
    var nodes = document.querySelectorAll("#ablauf .step");
    var steps = Array.prototype.map.call(nodes, function (li) {
      var h = li.querySelector("h3"), p = li.querySelector("p");
      return { title: h ? h.textContent : "", text: p ? p.textContent : "" };
    });
    if (steps.length) return steps;
    return [
      { title: "Anfrage senden", text: "Beschreiben Sie kurz, welche Arbeiten erledigt werden sollen." },
      { title: "Persönliche Abstimmung", text: "Wir klären Umfang, Termin und die nächsten Schritte." },
      { title: "Ausführung", text: "Die vereinbarten Arbeiten werden zuverlässig und sorgfältig durchgeführt." },
      { title: "Abschluss", text: "Nach Fertigstellung erfolgt eine gemeinsame Kontrolle." }
    ];
  }

  /** Stichwörter je Leistung (Schlüssel = Name in MT_DETAILS). */
  var SERVICE_KEYWORDS = {
    "Hausmeisterservice": ["hausmeister", "objektbetreuung", "objektkontrolle", "abfallbehalter", "muelltonne", "mulltonne", "leuchtmittel", "gluhbirne"],
    "Reparatur und Wartung": ["reparatur", "reparieren", "wartung", "instandhaltung", "regal", "gardinenstange", "beschlag", "silikon", "fuge", "locker", "kaputt", "defekt"],
    "Renovierungsarbeiten": ["renovier", "tapete", "tapezier", "modernisier", "aufbereitung", "auffrischung", "anstrich", "streichen", "maler", "lackier"],
    "Fußbodenlegearbeiten": ["fussboden", "bodenleg", "boden", "laminat", "vinyl", "teppich", "kork", "linoleum", "sockelleiste", "designbelag", "bodenbelag"],
    "Abbrucharbeiten bei Sanierungen": ["abbruch", "abriss", "ruckbau", "entkern", "demontage", "demontier", "sanierung"],
    "Garten- und Außenanlagenpflege": ["garten", "rasen", "hecke", "strauch", "beet", "laub", "unkraut", "grunschnitt", "aussenanlage", "aussenbereich", "bewasser"],
    "Reinigungsarbeiten aller Art": ["reinig", "putzen", "putz", "fenster", "glasreinigung", "treppenhaus", "buro", "praxis", "bauendreinigung", "unterhaltsreinigung", "sauber"]
  };

  // ---------------------------------------------------------------------------
  // Antworten (Regelbot)
  // ---------------------------------------------------------------------------

  var ACT_PHONE = { label: "Anrufen: " + CONFIG.phoneDisplay, href: "tel:" + CONFIG.phone };
  var ACT_MAIL = { label: "E-Mail schreiben", href: "mailto:" + CONFIG.email };
  var ACT_WA = CONFIG.whatsapp ? { label: "WhatsApp schreiben", href: "https://wa.me/" + CONFIG.whatsapp, external: true } : null;
  var ACT_REQUEST = { label: "Anfrage vorbereiten", flow: "request" };
  var ACT_CONTACT = { label: CONFIG.formWorks ? "Zum Kontaktformular" : "Zum Kontaktbereich", href: "#kontakt" };
  var ACT_SERVICES = { label: "Alle Leistungen ansehen", href: "#leistungen" };
  var CONTACT_ACTIONS = [ACT_REQUEST, ACT_PHONE, ACT_WA, ACT_MAIL, CONFIG.formWorks ? ACT_CONTACT : null].filter(Boolean);

  var TOPICS = ["Welche Leistungen bieten Sie an?", "Wo sind Sie tätig?", "Wie läuft ein Auftrag ab?", "Wie erreiche ich Sie?", "Anfrage vorbereiten"];

  var WAYS = CONFIG.formWorks ? "telefonisch, per E-Mail oder über das Kontaktformular" : "telefonisch oder per E-Mail";

  function formatService(s) {
    var lines = [s.title, ""];
    if (s.intro) lines.push(s.intro, "");
    if (s.items.length) {
      lines.push("Dazu gehören zum Beispiel:");
      s.items.forEach(function (t) { lines.push("• " + t); });
    }
    if (s.note) lines.push("", "Hinweis: " + s.note);
    lines.push("", "Ob Ihr konkretes Anliegen dazu passt, klären wir gern persönlich.");
    return { text: lines.join("\n"), actions: [{ label: "Anfrage vorbereiten", flow: "request", service: s.title }, ACT_SERVICES, ACT_PHONE], suggestions: ["Was kostet das?", "Wo sind Sie tätig?"] };
  }

  function servicesOverview() {
    var list = getServices();
    var lines = ["Wir bieten folgende Leistungen an:", ""];
    list.forEach(function (s) { lines.push("• " + s.title); });
    lines.push("", "Zu jeder Leistung nenne ich Ihnen gern Details – fragen Sie zum Beispiel „Was gehört zur Gartenpflege?“.");
    return { text: lines.join("\n"), actions: [ACT_SERVICES], suggestions: list.slice(0, 4).map(function (s) { return s.title; }) };
  }

  function contactReply() {
    return {
      text: [
        "Sie erreichen " + CONFIG.person + " (" + CONFIG.company + ") so:", "",
        "Telefon: " + CONFIG.phoneDisplay,
        "E-Mail: " + CONFIG.email,
        "Adresse: " + CONFIG.street + ", " + CONFIG.zip + " " + CONFIG.city, "",
        "Am einfachsten rufen Sie kurz an – oder Sie bereiten hier im Chat eine Anfrage vor, die Sie per E-Mail oder WhatsApp absenden."
      ].join("\n"),
      actions: CONTACT_ACTIONS
    };
  }

  function areaReply() {
    return {
      text: [
        "Wir sind in " + CONFIG.region + " im Einsatz. Unser Sitz ist in " + CONFIG.city + ".", "",
        "Ob Ihr Ort noch dazu gehört, bestätigen wir Ihnen am besten kurz persönlich – nennen Sie uns einfach die Adresse oder den Ort."
      ].join("\n"),
      actions: [{ label: "Einsatzgebiet ansehen", href: "#einsatzgebiet" }, ACT_REQUEST, ACT_PHONE],
      suggestions: ["Welche Leistungen bieten Sie an?", "Wie läuft ein Auftrag ab?"]
    };
  }

  function processReply() {
    var lines = ["So läuft ein Auftrag ab:", ""];
    getSteps().forEach(function (s, i) { lines.push((i + 1) + ". " + s.title + ": " + s.text); });
    return { text: lines.join("\n"), actions: [{ label: "Ablauf ansehen", href: "#ablauf" }, ACT_REQUEST, ACT_PHONE], suggestions: ["Wie erreiche ich Sie?", "Was kostet das?"] };
  }

  function priceReply() {
    return {
      text: [
        "Konkrete Preise nenne ich hier nicht, denn sie hängen vom Umfang und den Gegebenheiten vor Ort ab.", "",
        "Schildern Sie uns Ihr Vorhaben kurz " + WAYS + " – dann erhalten Sie eine persönliche Rückmeldung."
      ].join("\n"),
      actions: CONTACT_ACTIONS
    };
  }

  function appointmentReply() {
    return {
      text: [
        "Über Termine und kurzfristige Verfügbarkeit kann ich hier keine Auskunft geben, da ich keinen Einblick in die aktuelle Planung habe.", "",
        "Bitte fragen Sie direkt an – am schnellsten telefonisch. Nennen Sie dabei am besten Ihren Wunschzeitraum."
      ].join("\n"),
      actions: CONTACT_ACTIONS
    };
  }

  function hoursReply() {
    return {
      text: [
        "Feste Öffnungs- oder Erreichbarkeitszeiten sind auf dieser Seite nicht angegeben.", "",
        "Am besten rufen Sie an oder schreiben uns – wir melden uns zeitnah zurück."
      ].join("\n"),
      actions: CONTACT_ACTIONS
    };
  }

  function winterReply() {
    return {
      text: [
        "Der Winterdienst wird im Rahmen des Hausmeisterservice genannt – allerdings nur, sofern er vom Betrieb angeboten und angemeldet ist.", "",
        "Ob und in welchem Umfang er für Ihr Objekt möglich ist, klären wir bitte persönlich."
      ].join("\n"),
      actions: CONTACT_ACTIONS
    };
  }

  function aboReply() {
    return {
      text: [
        "Ab Januar 2027 erweitern wir unser Angebot um Abo-Pakete – für mehr Komfort, Flexibilität und Planungssicherheit.", "",
        "Alle Informationen zu Paketen, Leistungen und Preisen werden in Kürze veröffentlicht; Preise kann ich daher noch nicht nennen.", "",
        "Wenn Sie sich schon jetzt informieren möchten: Wir beraten Sie gern unverbindlich – " + WAYS + "."
      ].join("\n"),
      actions: [{ label: "Zur Abo-Ankündigung", href: "#abo" }, ACT_PHONE, ACT_WA, ACT_MAIL].filter(Boolean)
    };
  }

  function parquetReply() {
    return {
      text: [
        "Parkettverlegung gehört nicht zu unseren aufgeführten Leistungen.", "",
        "Bei den Fußbodenlegearbeiten nennen wir Laminat, Vinyl- und Designbeläge, Teppichboden sowie Kork- und Linoleumbeläge."
      ].join("\n"),
      actions: [ACT_SERVICES, ACT_REQUEST, ACT_PHONE]
    };
  }

  function outOfScopeReply() {
    return {
      text: [
        "Das ist auf dieser Seite nicht als eigene Leistung aufgeführt.", "",
        "Arbeiten an Elektro-, Gas-, Heizungs- und Wasserleitungen sowie an tragenden Bauteilen gehören nicht zu unseren Leistungen – dafür ist ein entsprechender Fachbetrieb zuständig. Bei anderen Wünschen fragen Sie am besten kurz an, dann sagen wir Ihnen ehrlich, ob wir helfen können."
      ].join("\n"),
      actions: [ACT_SERVICES, ACT_REQUEST, ACT_PHONE]
    };
  }

  function aboutReply() {
    return {
      text: [
        CONFIG.company + " wurde " + CONFIG.foundedYear + " von " + CONFIG.person + " in " + CONFIG.city + " gegründet. Er betreut Privatkunden, Unternehmen und Hausverwaltungen persönlich und ist Ihr direkter Ansprechpartner. Aktuell betreut das Unternehmen " + CONFIG.objects + " Objekte.", "",
        "Mehr finden Sie im Bereich „Über uns“."
      ].join("\n"),
      actions: [{ label: "Über uns", href: "#ueber-uns" }, ACT_REQUEST, ACT_PHONE]
    };
  }

  function legalReply(kind) {
    return kind === "impressum"
      ? { text: "Die Angaben zum Anbieter finden Sie im Impressum.", actions: [{ label: "Zum Impressum", href: "impressum.html" }] }
      : { text: "Informationen zum Datenschutz finden Sie in der Datenschutzerklärung.", actions: [{ label: "Zur Datenschutzerklärung", href: "datenschutz.html" }] };
  }

  function greetingReply() {
    return {
      text: [
        "Guten Tag! Ich bin der digitale Assistent von " + CONFIG.company + ".", "",
        "Ich beantworte Ihre Fragen zu Leistungen, Einsatzgebiet, Ablauf und Kontakt. Bei Preisen und Terminen verweise ich Sie an die persönliche Anfrage."
      ].join("\n"),
      suggestions: TOPICS
    };
  }

  function fallbackReply() {
    return {
      text: [
        "Dazu habe ich leider keine gesicherte Information, und ich möchte Ihnen nichts Falsches sagen.", "",
        "Bei Fragen zu Leistungen, Einsatzgebiet, Ablauf oder Kontakt helfe ich gern. Für alles Weitere erreichen Sie uns persönlich."
      ].join("\n"),
      actions: CONTACT_ACTIONS,
      suggestions: TOPICS
    };
  }

  // Erkennung: höchstes Gewicht (dann meiste Treffer) gewinnt.
  var INTENTS = [
    { weight: 5, keywords: ["parkett"], reply: parquetReply },
    { weight: 4, reply: outOfScopeReply, keywords: [
      "elektr", "strom", "steckdose", "sicherung", "lichtschalter",
      "sanitar", "wasserhahn", "rohr", "verstopf", "heizung", "therme", "gasleitung", "wasserleitung",
      "dach", "dachrinne", "fliese", "maurer", "mauer", "estrich", "stuckateur", "tragende",
      "asbest", "schimmel", "fenster einbau", "tischler", "schreiner"] },
    { weight: 4, keywords: ["winterdienst", "schnee", "streuen", "glatteis", "raumdienst"], reply: winterReply },
    { weight: 4, keywords: ["abo", "abonnement", "paket", "ab januar", "monatlich"], reply: aboReply },
    { weight: 4, keywords: ["impressum", "anbieterkennzeichnung"], reply: function () { return legalReply("impressum"); } },
    { weight: 4, keywords: ["datenschutz", "dsgvo", "daten gespeichert"], reply: function () { return legalReply("datenschutz"); } },
    { weight: 3, reply: priceReply, keywords: ["preis", "kosten", "kostet", "teuer", "angebot erstellen", "kostenvoranschlag", "stundensatz", "stundenlohn", "was zahl", "vergutung", "honorar", "kostenlos", "gratis", "unverbindlich"] },
    { weight: 3, reply: appointmentReply, keywords: ["termin", "wann", "verfugbar", "kurzfristig", "dringend", "notfall", "sofort", "wartezeit", "zeit haben", "zeit hatten", "woche", "kapazitat"] },
    { weight: 3, keywords: ["offnungszeit", "sprechzeit", "geoffnet", "uhrzeit"], reply: hoursReply },
    { weight: 2, reply: contactReply, keywords: ["kontakt", "erreich", "telefon", "anrufen", "nummer", "mail", "schreiben", "anfrage", "anfragen", "formular", "rufnummer", "handy", "ansprechpartner", "adresse", "anschrift"] },
    { weight: 2, reply: areaReply, keywords: ["einsatzgebiet", "gebiet", "region", "umgebung", "paderborn", "wo seid", "wo sind", "wo arbeit", "wo tatig", "stadt", "ort", "umkreis", "entfernung", "anfahrt", "kommen sie", "fahren sie", "bielefeld", "lippstadt", "gutersloh", "detmold", "warburg", "salzkotten", "delbruck", "bad lippspringe"] },
    { weight: 2, reply: processReply, keywords: ["ablauf", "vorgehen", "wie funktioniert", "wie lauft", "wie geht", "schritte", "prozess", "zusammenarbeit", "beauftragen", "auftrag erteilen"] },
    { weight: 2, reply: servicesOverview, keywords: ["leistung", "angebot", "was machen", "was bieten", "was konnen", "dienstleistung", "service", "tatigkeit", "arbeiten sie", "spektrum", "uberblick"] },
    { weight: 2, reply: aboutReply, keywords: ["wer sind", "uber uns", "uber sie", "firma", "unternehmen", "markus", "fres", "inhaber", "gegrundet", "erfahrung", "referenz"] }
  ];

  var GREETINGS = ["hallo", "hi", "hey", "moin", "servus", "guten tag", "guten morgen", "guten abend", "grus gott"];
  var THANKS = ["danke", "dankeschon", "vielen dank", "super", "prima", "perfekt"];
  var BYE = ["tschuss", "tschus", "auf wiedersehen", "bis bald", "ciao", "wiederschauen"];

  function answerQuestion(question) {
    var text = normalize(question);
    if (!text) return fallbackReply();

    var candidates = [];
    INTENTS.forEach(function (intent) {
      var hits = countHits(text, intent.keywords);
      if (hits > 0) candidates.push({ score: intent.weight * 10 + hits, reply: intent.reply });
    });
    // Konkrete Leistung schlägt allgemeine Themen, aber nicht gezielte Fragen
    // nach Preis, Termin, Winterdienst, Abo, Parkett oder Fremdleistungen.
    getServices().forEach(function (s) {
      var hits = countHits(text, SERVICE_KEYWORDS[s.key] || []);
      if (hits > 0) candidates.push({ score: 25 + hits, reply: function () { return formatService(s); } });
    });

    if (candidates.length) {
      var best = candidates[0];
      candidates.forEach(function (c) { if (c.score > best.score) best = c; });
      return best.reply();
    }
    if (countHits(text, GREETINGS)) return greetingReply();
    if (countHits(text, THANKS)) return { text: "Sehr gern! Gibt es noch etwas, bei dem ich helfen kann?", suggestions: TOPICS };
    if (countHits(text, BYE)) return { text: "Auf Wiedersehen und vielen Dank für Ihr Interesse an " + CONFIG.company + "!" };
    return fallbackReply();
  }

  // ---------------------------------------------------------------------------
  // Optionaler KI-Vermittler
  // ---------------------------------------------------------------------------

  var PLACEHOLDERS = { KONTAKT: ACT_CONTACT, TELEFON: ACT_PHONE, MAIL: ACT_MAIL, LEISTUNGEN: ACT_SERVICES, ANFRAGE: ACT_REQUEST, WHATSAPP: ACT_WA };

  function parseRemote(raw) {
    var actions = [];
    var text = raw.replace(/\[\[([A-ZÄÖÜ]+)\]\]/g, function (m, key) {
      var a = PLACEHOLDERS[key];
      if (a && !actions.some(function (x) { return x.href === a.href; })) actions.push(a);
      return "";
    }).replace(/[ \t]+\n/g, "\n").trim();
    return { text: text, actions: actions };
  }

  function askRemote(history) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, TIMEOUT_MS);
    return fetch(CONFIG.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-MAX_TURNS) }),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || typeof data.reply !== "string" || !data.reply.trim()) throw new Error("empty");
      return parseRemote(data.reply);
    }).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  var REMOTE = !!CONFIG.apiUrl;

  function getReply(history) {
    var question = history[history.length - 1].content;
    if (!REMOTE) return Promise.resolve(answerQuestion(question));
    return askRemote(history).catch(function () {
      var fb = answerQuestion(question);
      fb.text = "Der KI-Assistent ist gerade nicht erreichbar. Ich antworte daher mit den hinterlegten Informationen:\n\n" + fb.text;
      return fb;
    });
  }

  // ---------------------------------------------------------------------------
  // Oberfläche
  // ---------------------------------------------------------------------------

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k];
      else if (k === "class") node.className = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  var SVG_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.2-4.3A8 8 0 1 1 21 12z"/></svg>';
  var SVG_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  var SVG_SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12 20 4l-4 16-4-6z"/><path d="M12 14l8-10"/></svg>';

  function init() {
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var history = []; // für den optionalen KI-Vermittler
    var greeted = false, pending = false, lastSuggestions = null;

    var launcher = el("button", {
      type: "button", class: "mtc-launcher", "aria-expanded": "false", "aria-controls": "mtc-panel",
      "aria-label": "Chat öffnen: Fragen zu Leistungen, Einsatzgebiet und Kontakt"
    });
    launcher.innerHTML = SVG_CHAT;

    var closeBtn = el("button", { type: "button", class: "mtc-close", "aria-label": "Chat schließen" });
    closeBtn.innerHTML = SVG_CLOSE;

    var log = el("div", { class: "mtc-log", role: "log", "aria-live": "polite", "aria-label": "Gesprächsverlauf" });
    var input = el("input", { type: "text", class: "mtc-input", id: "mtc-input", maxlength: String(MAX_INPUT), autocomplete: "off", placeholder: "Ihre Frage …" });
    var sendBtn = el("button", { type: "submit", class: "mtc-send", "aria-label": "Nachricht senden", disabled: "" });
    sendBtn.innerHTML = SVG_SEND;

    var note = el("p", { class: "mtc-note" });
    if (REMOTE) {
      note.appendChild(document.createTextNode("Automatischer KI-Assistent, keine verbindliche Auskunft. Ihre Eingaben werden zur Beantwortung an einen externen KI-Dienst übertragen – bitte geben Sie keine persönlichen Daten ein. Mehr in der "));
      note.appendChild(el("a", { href: "datenschutz.html", text: "Datenschutzerklärung" }));
      note.appendChild(document.createTextNode("."));
    } else {
      note.textContent = "Automatischer Assistent, keine verbindliche Auskunft. Ihre Eingaben werden nicht gespeichert oder übertragen.";
    }

    var form = el("form", { class: "mtc-form" }, [
      el("div", { class: "mtc-inputrow" }, [el("label", { class: "mtc-sr", for: "mtc-input", text: "Ihre Frage" }), input, sendBtn]),
      note
    ]);

    var panel = el("div", {
      class: "mtc-panel", id: "mtc-panel", role: "dialog", tabindex: "-1", hidden: "",
      "aria-label": "Chat mit dem Assistenten von " + CONFIG.company
    }, [
      el("div", { class: "mtc-head" }, [
        el("div", {}, [el("div", { class: "mtc-title", text: "Digitaler Assistent" }), el("div", { class: "mtc-sub", text: CONFIG.company + " · " + CONFIG.city })]),
        closeBtn
      ]),
      log,
      form
    ]);

    document.body.appendChild(panel);
    document.body.appendChild(launcher);

    function scrollLog() { log.scrollTop = log.scrollHeight; }

    function clearChips() {
      var old = log.querySelectorAll(".mtc-chips");
      Array.prototype.forEach.call(old, function (n) { n.parentNode.removeChild(n); });
    }

    function addUser(text) {
      clearChips();
      log.appendChild(el("div", { class: "mtc-row user" }, [el("div", { class: "mtc-bubble", text: text })]));
      scrollLog();
    }

    function addBot(reply) {
      clearChips();
      var row = el("div", { class: "mtc-row" }, [el("div", { class: "mtc-bubble", text: reply.text })]);
      if (reply.actions && reply.actions.length) {
        var acts = el("div", { class: "mtc-actions" });
        reply.actions.filter(Boolean).forEach(function (a) {
          if (a.flow) {
            // Führt durch eine kurze Abfrage im Chat (siehe startRequest).
            var btn = el("button", { type: "button", class: "mtc-action", text: a.label });
            btn.addEventListener("click", function () { startRequest(a.service); });
            acts.appendChild(btn);
            return;
          }
          var attrs = { class: "mtc-action", href: a.href, text: a.label };
          if (a.external) { attrs.target = "_blank"; attrs.rel = "noopener noreferrer"; }
          var link = el("a", attrs);
          // Nur Sprungmarken auf der Seite schließen das Fenster; E-Mail,
          // WhatsApp und Telefon lassen den Chat geöffnet.
          if (a.href.charAt(0) === "#") link.addEventListener("click", function () { setOpen(false, false); });
          acts.appendChild(link);
        });
        row.appendChild(acts);
      }
      if (reply.suggestions && reply.suggestions.length) {
        var chips = el("div", { class: "mtc-chips" });
        reply.suggestions.forEach(function (s) {
          var chip = el("button", { type: "button", class: "mtc-chip", text: s });
          chip.addEventListener("click", function () { send(s); });
          chips.appendChild(chip);
        });
        row.appendChild(chips);
      }
      log.appendChild(row);
      scrollLog();
    }

    function setTyping(on) {
      var existing = log.querySelector(".mtc-typingrow");
      if (!on) { if (existing) existing.parentNode.removeChild(existing); return; }
      if (existing) return;
      var dots = el("div", { class: "mtc-typing" }, [el("span", { class: "mtc-sr", text: "Der Assistent schreibt …" }), el("i"), el("i"), el("i")]);
      log.appendChild(el("div", { class: "mtc-row mtc-typingrow" }, [dots]));
      scrollLog();
    }

    // -----------------------------------------------------------------
    // Anfrage vorbereiten: kurze Abfrage im Chat, am Ende eine fertige
    // Nachricht für E-Mail oder WhatsApp. Die Angaben bleiben auf dem Gerät
    // (auch im KI-Modus: sie gehen nie an den Vermittler) und verlassen es
    // erst, wenn der Besucher selbst in seiner E-Mail-App/WhatsApp absendet.
    // -----------------------------------------------------------------
    var flow = null;
    var SKIP = "Überspringen", CANCEL = "Abbrechen", OTHER = "Sonstige Anfrage";

    function endFlow() { flow = null; input.placeholder = "Ihre Frage …"; }

    function wantsRequest(n) {
      return ["anfrage stellen", "anfrage vorbereiten", "anfrage senden", "anfrage schreiben", "kontakt aufnehmen", "neue anfrage"].some(function (k) { return n.indexOf(normalize(k)) !== -1; });
    }

    function flowAsk(step) {
      flow.step = step;
      input.placeholder = "Ihre Antwort …";
      if (step === "service") {
        var chips = getServices().map(function (s) { return s.title; }).concat([OTHER, CANCEL]);
        addBot({ text: "Welche Leistung interessiert Sie?", suggestions: chips });
      } else if (step === "place") {
        addBot({ text: "In welchem Ort oder Stadtteil sollen die Arbeiten stattfinden?", suggestions: [CANCEL] });
      } else if (step === "desc") {
        addBot({ text: "Beschreiben Sie bitte kurz, was gemacht werden soll (z. B. Größe, Zeitraum, Besonderheiten).", suggestions: [SKIP, CANCEL] });
      } else {
        addBot({ text: "Wie dürfen wir Sie ansprechen? (Name, optional)", suggestions: [SKIP, CANCEL] });
      }
    }

    function startRequest(service) {
      flow = { step: "", data: { service: service || "", place: "", desc: "", name: "" } };
      addBot({ text: "Gern bereite ich Ihre Anfrage vor. Sie senden sie anschließend selbst per E-Mail oder WhatsApp an uns – bis dahin bleiben Ihre Angaben auf Ihrem Gerät. Mit „Abbrechen“ können Sie jederzeit aufhören." });
      flowAsk(service ? "place" : "service");
      if (panel.hidden) setOpen(true, false);
      input.focus({ preventScroll: true });
    }

    function finishRequest() {
      var d = flow.data;
      endFlow();
      var body = ["Guten Tag,", "", "ich interessiere mich für folgende Leistung: " + d.service, "Ort: " + d.place];
      if (d.desc) body.push("Beschreibung: " + d.desc);
      body.push("", "Bitte melden Sie sich bei mir.", "", "Mit freundlichen Grüßen");
      if (d.name) body.push(d.name);
      var plain = body.join("\n");
      var subject = "Anfrage: " + d.service + " – " + d.place;
      var actions = [
        { label: "Per E-Mail senden", href: "mailto:" + CONFIG.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body.join("\r\n")) },
        ACT_WA ? { label: "Per WhatsApp senden", href: ACT_WA.href + "?text=" + encodeURIComponent(plain), external: true } : null,
        ACT_PHONE
      ].filter(Boolean);
      addBot({
        text: "Ihre Anfrage ist vorbereitet. Mit den Schaltflächen öffnet sich eine fertige Nachricht in Ihrer E-Mail-App bzw. in WhatsApp. Dort können Sie sie noch ändern, Ihre Telefonnummer ergänzen und selbst absenden – erst dann geht sie an uns.\n\nVorschau:\n" + plain,
        actions: actions,
        suggestions: ["Neue Anfrage"]
      });
    }

    function handleFlow(text) {
      var n = normalize(text);
      if (["abbrechen", "stopp", "stop", "zuruck", "beenden"].indexOf(n) !== -1) {
        endFlow();
        addBot({ text: "Kein Problem, ich habe die Anfrage verworfen. Wobei kann ich sonst helfen?", suggestions: TOPICS });
        return;
      }
      var d = flow.data, skip = n === normalize(SKIP);
      if (flow.step === "service") {
        var found = null, bestHits = 0;
        getServices().forEach(function (s) {
          var hits = normalize(s.title) === n ? 99 : countHits(n, SERVICE_KEYWORDS[s.key] || []);
          if (hits > bestHits) { bestHits = hits; found = s.title; }
        });
        d.service = found || (n === normalize(OTHER) ? OTHER : "Sonstiges: " + text);
        flowAsk("place");
      } else if (flow.step === "place") {
        d.place = text;
        flowAsk("desc");
      } else if (flow.step === "desc") {
        d.desc = skip ? "" : text;
        flowAsk("name");
      } else {
        d.name = skip ? "" : text;
        finishRequest();
      }
    }

    function send(raw) {
      var text = String(raw).trim().slice(0, MAX_INPUT);
      if (!text || pending) return;
      if (flow || wantsRequest(normalize(text))) {
        addUser(text);
        input.value = "";
        sendBtn.disabled = true;
        if (flow) handleFlow(text); else startRequest();
        return;
      }
      history.push({ role: "user", content: text });
      addUser(text);
      input.value = "";
      sendBtn.disabled = true;
      pending = true;
      setTyping(true);
      var delay = REMOTE || reduced ? Promise.resolve() : new Promise(function (r) { setTimeout(r, 350); });
      Promise.all([getReply(history), delay]).then(function (res) { return res[0]; }).catch(function () {
        return { text: "Das hat leider nicht geklappt. Bitte versuchen Sie es erneut oder rufen Sie uns an: " + CONFIG.phoneDisplay + "." };
      }).then(function (reply) {
        setTyping(false);
        history.push({ role: "assistant", content: reply.text });
        addBot(reply);
        pending = false;
        sendBtn.disabled = !input.value.trim();
      });
    }

    function setOpen(open, returnFocus) {
      panel.hidden = !open;
      launcher.setAttribute("aria-expanded", open ? "true" : "false");
      launcher.setAttribute("aria-label", open ? "Chat schließen" : "Chat öffnen: Fragen zu Leistungen, Einsatzgebiet und Kontakt");
      launcher.innerHTML = open ? SVG_CLOSE : SVG_CHAT;
      if (open) {
        if (!greeted) { greeted = true; var g = greetingReply(); addBot(g); }
        var fine = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
        (fine ? input : panel).focus({ preventScroll: true });
        scrollLog();
      } else if (returnFocus) {
        launcher.focus({ preventScroll: true });
      }
    }

    launcher.addEventListener("click", function () { setOpen(panel.hidden, false); });
    closeBtn.addEventListener("click", function () { setOpen(false, true); });
    panel.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.stopPropagation(); setOpen(false, true); }
    });
    input.addEventListener("input", function () { sendBtn.disabled = pending || !input.value.trim(); });
    form.addEventListener("submit", function (e) { e.preventDefault(); send(input.value); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
