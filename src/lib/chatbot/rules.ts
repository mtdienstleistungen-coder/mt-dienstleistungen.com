import { company } from "@/config/company";
import { services, type Service } from "@/config/services";
import { steps } from "@/components/home/ProcessSection";
import type { BotReply, ChatAction } from "./types";

/**
 * Regelbasierter Assistent (ohne externes Modell).
 *
 * Alle Aussagen über Leistungen, Firmendaten und Ablauf stammen direkt aus
 * `services.ts`, `company.ts` und der Ablauf-Sektion – es gibt hier keine
 * eigenen Leistungs- oder Preisangaben. Was nicht hinterlegt ist (Preise,
 * Termine, Öffnungszeiten, genaue Einsatzradien), wird NICHT erfunden,
 * sondern an die Kontaktmöglichkeiten verwiesen.
 */

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------

/**
 * Vereinheitlicht Eingaben: Kleinschreibung, Umlaute/ß/„ae, oe, ue“ werden
 * gleich behandelt (so findet „Gruenschnitt“ dasselbe wie „Grünschnitt“).
 * Wird auf Eingabe UND Stichwörter angewendet.
 */
function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasKeyword(normalizedText: string, keyword: string): boolean {
  const key = normalize(keyword);
  // Sehr kurze Stichwörter nur als ganzes Wort, sonst gäbe es Zufallstreffer.
  if (key.length <= 3) {
    return new RegExp(`(^| )${key}( |$)`).test(normalizedText);
  }
  return normalizedText.includes(key);
}

const phoneAction: ChatAction = {
  label: `Anrufen: ${company.phoneDisplay}`,
  href: `tel:${company.phone}`,
};
const formAction: ChatAction = { label: "Zum Kontaktformular", href: "/#kontakt" };
const mailAction: ChatAction = { label: "E-Mail schreiben", href: `mailto:${company.email}` };
const servicesAction: ChatAction = { label: "Alle Leistungen ansehen", href: "/#leistungen" };

const contactActions: ChatAction[] = [formAction, phoneAction];

const topicSuggestions = ["Welche Leistungen bieten Sie an?", "Wo sind Sie tätig?", "Wie läuft ein Auftrag ab?", "Wie erreiche ich Sie?"];

// ---------------------------------------------------------------------------
// Leistungen
// ---------------------------------------------------------------------------

/** Stichwörter je Leistung (Schlüssel = slug aus services.ts). */
const serviceKeywords: Record<string, string[]> = {
  hausmeisterservice: ["hausmeister", "objektbetreuung", "objektkontrolle", "abfallbehalter", "muelltonne", "mulltonne", "leuchtmittel", "gluhbirne"],
  "reparatur-wartung": ["reparatur", "reparieren", "wartung", "instandhaltung", "regal", "gardinenstange", "beschlag", "silikon", "fuge", "locker", "kaputt", "defekt"],
  renovierung: ["renovier", "tapete", "tapezier", "modernisier", "aufbereitung", "auffrischung"],
  bodenlegearbeiten: ["fussboden", "bodenleg", "boden", "laminat", "vinyl", "teppich", "kork", "linoleum", "sockelleiste", "designbelag", "bodenbelag"],
  abbrucharbeiten: ["abbruch", "abriss", "ruckbau", "entkern", "demontage", "demontier", "sanierung"],
  "garten-aussenanlagen": ["garten", "rasen", "hecke", "strauch", "beet", "laub", "unkraut", "grunschnitt", "aussenanlage", "aussenbereich", "bewasser"],
  reinigungsarbeiten: ["reinig", "putzen", "putz", "fenster", "glasreinigung", "treppenhaus", "buro", "praxis", "bauendreinigung", "unterhaltsreinigung", "sauber"],
};

function formatService(service: Service): BotReply {
  const lines: string[] = [`${service.title}`, "", service.description, "", "Dazu gehören zum Beispiel:"];
  for (const task of service.tasks) lines.push(`• ${task}`);
  if (service.note) lines.push("", `Hinweis: ${service.note}`);
  lines.push("", "Ob Ihr konkretes Anliegen dazu passt, klären wir gern persönlich.");
  return {
    text: lines.join("\n"),
    actions: [servicesAction, formAction],
    suggestions: ["Was kostet das?", "Wo sind Sie tätig?"],
  };
}

function servicesOverview(): BotReply {
  const lines = ["Wir bieten folgende Leistungen an:", ""];
  for (const service of services) lines.push(`• ${service.title}`);
  lines.push("", "Zu jeder Leistung nenne ich Ihnen gern Details – fragen Sie einfach danach, zum Beispiel „Was gehört zur Gartenpflege?“.");
  return {
    text: lines.join("\n"),
    actions: [servicesAction],
    suggestions: services.slice(0, 4).map((s) => s.title),
  };
}

// ---------------------------------------------------------------------------
// Feste Antworten
// ---------------------------------------------------------------------------

function contactReply(): BotReply {
  return {
    text: [
      `Sie erreichen ${company.contactPerson} (${company.name}) so:`,
      "",
      `Telefon: ${company.phoneDisplay}`,
      `E-Mail: ${company.email}`,
      `Adresse: ${company.address.street}, ${company.address.zip} ${company.address.city}`,
      "",
      "Am einfachsten schildern Sie Ihr Anliegen kurz im Kontaktformular.",
    ].join("\n"),
    actions: [formAction, phoneAction, mailAction],
  };
}

function areaReply(): BotReply {
  return {
    text: [
      `Wir sind in ${company.region} im Einsatz. Unser Sitz ist in ${company.address.city}.`,
      "",
      "Ob Ihr Ort noch dazu gehört, können wir Ihnen am besten kurz persönlich bestätigen – nennen Sie uns einfach Ihre Adresse oder den Ort.",
    ].join("\n"),
    actions: [{ label: "Einsatzgebiet ansehen", href: "/#einsatzgebiet" }, ...contactActions],
    suggestions: ["Welche Leistungen bieten Sie an?", "Wie läuft ein Auftrag ab?"],
  };
}

function processReply(): BotReply {
  const lines = ["So läuft ein Auftrag ab:", ""];
  for (const step of steps) lines.push(`${Number(step.number)}. ${step.title}: ${step.description}`);
  return {
    text: lines.join("\n"),
    actions: [{ label: "Ablauf ansehen", href: "/#ablauf" }, formAction],
    suggestions: ["Wie erreiche ich Sie?", "Was kostet das?"],
  };
}

function priceReply(): BotReply {
  return {
    text: [
      "Konkrete Preise nenne ich hier nicht, denn sie hängen vom Umfang und den Gegebenheiten vor Ort ab.",
      "",
      "Schildern Sie uns Ihr Vorhaben kurz im Kontaktformular oder rufen Sie an – dann erhalten Sie eine persönliche Rückmeldung.",
    ].join("\n"),
    actions: contactActions,
  };
}

function appointmentReply(): BotReply {
  return {
    text: [
      "Über Termine und kurzfristige Verfügbarkeit kann ich hier keine Auskunft geben, da ich keinen Einblick in die aktuelle Planung habe.",
      "",
      "Bitte fragen Sie direkt an – am schnellsten telefonisch. Im Formular nennen Sie am besten Ihren Wunschzeitraum.",
    ].join("\n"),
    actions: [phoneAction, formAction],
  };
}

function hoursReply(): BotReply {
  return {
    text: [
      "Feste Öffnungs- oder Erreichbarkeitszeiten sind auf dieser Seite nicht angegeben.",
      "",
      "Am besten rufen Sie an oder schreiben uns über das Kontaktformular – wir melden uns schnellstmöglich zurück.",
    ].join("\n"),
    actions: contactActions,
  };
}

function winterReply(): BotReply {
  return {
    text: [
      "Der Winterdienst wird im Rahmen des Hausmeisterservice genannt – allerdings nur, sofern er vom Betrieb angeboten und angemeldet ist.",
      "",
      "Ob und in welchem Umfang er für Ihr Objekt möglich ist, klären wir bitte persönlich.",
    ].join("\n"),
    actions: contactActions,
  };
}

function parquetReply(): BotReply {
  return {
    text: [
      "Parkettverlegung gehört nicht zu unseren aufgeführten Leistungen.",
      "",
      "Für die Fußbodenlegearbeiten nennen wir Laminat, Vinyl- und Designbeläge, Teppichboden sowie Kork- und Linoleumbeläge.",
    ].join("\n"),
    actions: [servicesAction, formAction],
  };
}

function outOfScopeReply(): BotReply {
  return {
    text: [
      "Das ist auf dieser Seite nicht als eigene Leistung aufgeführt.",
      "",
      "Arbeiten an Elektro-, Gas-, Heizungs- und Wasserleitungen sowie an tragenden Bauteilen gehören nicht zu unseren Leistungen – dafür ist ein entsprechender Fachbetrieb zuständig. Bei anderen Wünschen fragen Sie am besten kurz an, dann sagen wir Ihnen ehrlich, ob wir helfen können.",
    ].join("\n"),
    actions: [servicesAction, ...contactActions],
  };
}

function aboutReply(): BotReply {
  return {
    text: [
      `${company.name} ist ein Unternehmen aus ${company.address.city}. Ansprechpartner ist ${company.contactPerson}.`,
      "",
      "Mehr über uns finden Sie im Bereich „Über uns“.",
    ].join("\n"),
    actions: [{ label: "Über uns", href: "/#ueber-uns" }, ...contactActions],
  };
}

function legalReply(kind: "impressum" | "datenschutz"): BotReply {
  return kind === "impressum"
    ? { text: "Die Angaben zum Anbieter finden Sie im Impressum.", actions: [{ label: "Zum Impressum", href: "/impressum/" }] }
    : {
        text: "Informationen zum Datenschutz finden Sie in der Datenschutzerklärung.",
        actions: [{ label: "Zur Datenschutzerklärung", href: "/datenschutz/" }],
      };
}

export const greetingReply: BotReply = {
  text: [
    `Guten Tag! Ich bin der digitale Assistent von ${company.name}.`,
    "",
    "Ich beantworte Ihre Fragen zu Leistungen, Einsatzgebiet, Ablauf und Kontakt. Bei Preisen und Terminen verweise ich Sie an die persönliche Anfrage.",
  ].join("\n"),
  suggestions: topicSuggestions,
};

function fallbackReply(): BotReply {
  return {
    text: [
      "Dazu habe ich leider keine gesicherte Information, und ich möchte Ihnen nichts Falsches sagen.",
      "",
      "Bei Fragen zu Leistungen, Einsatzgebiet, Ablauf oder Kontakt helfe ich gern. Für alles Weitere erreichen Sie uns persönlich.",
    ].join("\n"),
    actions: contactActions,
    suggestions: topicSuggestions,
  };
}

// ---------------------------------------------------------------------------
// Erkennung
// ---------------------------------------------------------------------------

type Intent = {
  id: string;
  keywords: string[];
  /** Höheres Gewicht gewinnt bei mehreren Treffern. */
  weight?: number;
  reply: () => BotReply;
};

const intents: Intent[] = [
  { id: "parkett", keywords: ["parkett"], weight: 5, reply: parquetReply },
  {
    id: "ausserhalb",
    keywords: [
      "elektr", "strom", "steckdose", "sicherung", "lichtschalter",
      "sanitar", "wasserhahn", "rohr", "verstopf", "heizung", "therme", "gasleitung", "wasserleitung",
      "dach", "dachrinne", "fliese", "maurer", "mauer", "estrich", "stuckateur", "tragende",
      "asbest", "schimmel", "maler", "anstrich", "streichen", "lackier", "fenster einbau", "tischler", "schreiner",
    ],
    weight: 4,
    reply: outOfScopeReply,
  },
  { id: "winter", keywords: ["winterdienst", "schnee", "streuen", "glatteis", "raumdienst"], weight: 4, reply: winterReply },
  { id: "impressum", keywords: ["impressum", "anbieterkennzeichnung"], weight: 4, reply: () => legalReply("impressum") },
  { id: "datenschutz", keywords: ["datenschutz", "dsgvo", "daten gespeichert"], weight: 4, reply: () => legalReply("datenschutz") },
  { id: "preis", keywords: ["preis", "kosten", "kostet", "teuer", "angebot erstellen", "kostenvoranschlag", "stundensatz", "stundenlohn", "was zahl", "vergutung", "honorar", "kostenlos", "gratis", "unverbindlich"], weight: 3, reply: priceReply },
  { id: "termin", keywords: ["termin", "wann", "verfugbar", "kurzfristig", "dringend", "notfall", "sofort", "wartezeit", "zeit haben", "zeit hatten", "woche", "kapazitat"], weight: 3, reply: appointmentReply },
  { id: "zeiten", keywords: ["offnungszeit", "sprechzeit", "geoffnet", "uhrzeit"], weight: 3, reply: hoursReply },
  { id: "kontakt", keywords: ["kontakt", "erreich", "telefon", "anrufen", "nummer", "mail", "schreiben", "anfrage", "anfragen", "formular", "rufnummer", "handy", "ansprechpartner", "adresse", "anschrift"], weight: 2, reply: contactReply },
  { id: "gebiet", keywords: ["einsatzgebiet", "gebiet", "region", "umgebung", "paderborn", "wo seid", "wo sind", "wo arbeit", "wo tatig", "stadt", "ort", "umkreis", "entfernung", "anfahrt", "kommen sie", "fahren sie", "bielefeld", "lippstadt", "gutersloh", "detmold", "warburg", "salzkotten", "delbruck", "bad lippspringe"], weight: 2, reply: areaReply },
  { id: "ablauf", keywords: ["ablauf", "vorgehen", "wie funktioniert", "wie lauft", "wie geht", "schritte", "prozess", "zusammenarbeit", "beauftragen", "auftrag erteilen"], weight: 2, reply: processReply },
  { id: "leistungen", keywords: ["leistung", "angebot", "was machen", "was bieten", "was konnen", "was bieten sie", "dienstleistung", "service", "tatigkeit", "arbeiten sie", "spektrum", "uberblick"], weight: 2, reply: servicesOverview },
  { id: "ueber", keywords: ["wer sind", "uber uns", "uber sie", "firma", "unternehmen", "markus", "fres", "inhaber", "gegrundet", "erfahrung", "referenz"], weight: 2, reply: aboutReply },
];

const greetingKeywords = ["hallo", "hi", "hey", "moin", "servus", "guten tag", "guten morgen", "guten abend", "grus gott"];
const thanksKeywords = ["danke", "dankeschon", "vielen dank", "super", "prima", "perfekt"];
const byeKeywords = ["tschuss", "tschus", "auf wiedersehen", "bis bald", "ciao", "wiederschauen"];

/**
 * Liefert die passende Antwort auf eine Besucherfrage.
 * Die Auswahl ist deterministisch: höchste Treffer-Punktzahl gewinnt,
 * konkrete Leistungsfragen (z. B. „Laminat“) zählen mehr als Allgemeines.
 */
export function answerQuestion(question: string): BotReply {
  const text = normalize(question);
  if (!text) return fallbackReply();

  const candidates: { score: number; reply: () => BotReply }[] = [];

  for (const intent of intents) {
    const hits = intent.keywords.filter((kw) => hasKeyword(text, kw)).length;
    if (hits > 0) candidates.push({ score: (intent.weight ?? 1) * 10 + hits, reply: intent.reply });
  }

  // Konkrete Leistung erkannt? Ein spezifischer Treffer schlägt allgemeine
  // Themen (Leistungen, Ablauf, Gebiet, Kontakt), aber NICHT gezielte Fragen
  // nach Preis, Termin, Winterdienst, Parkett oder Leistungen außerhalb des
  // Angebots – dort wäre die Leistungsbeschreibung die falsche Antwort.
  for (const service of services) {
    const keys = serviceKeywords[service.slug] ?? [];
    const hits = keys.filter((kw) => hasKeyword(text, kw)).length;
    if (hits > 0) candidates.push({ score: 25 + hits, reply: () => formatService(service) });
  }

  if (candidates.length > 0) {
    const best = candidates.reduce((a, b) => (b.score > a.score ? b : a));
    return best.reply();
  }

  if (greetingKeywords.some((kw) => hasKeyword(text, kw))) return greetingReply;
  if (thanksKeywords.some((kw) => hasKeyword(text, kw))) {
    return { text: "Sehr gern! Gibt es noch etwas, bei dem ich helfen kann?", suggestions: topicSuggestions };
  }
  if (byeKeywords.some((kw) => hasKeyword(text, kw))) {
    return { text: "Auf Wiedersehen und vielen Dank für Ihr Interesse an " + company.name + "!" };
  }
  return fallbackReply();
}

/** Aktionen, die ein KI-Dienst per Platzhalter [[KONTAKT]] usw. anfordern kann. */
export const actionPlaceholders: Record<string, ChatAction> = {
  KONTAKT: formAction,
  TELEFON: phoneAction,
  MAIL: mailAction,
  LEISTUNGEN: servicesAction,
};
