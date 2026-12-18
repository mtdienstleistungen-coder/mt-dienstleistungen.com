import { actionPlaceholders, answerQuestion } from "./rules";
import type { BotReply, ChatAction, ChatTurn } from "./types";

/**
 * Wahl der Antwortquelle.
 *
 * - Standard (leer): regelbasierter Assistent im Browser, ohne externen Dienst.
 *   Keine Eingabe verlässt das Gerät.
 * - Mit gesetzter Adresse `NEXT_PUBLIC_CHATBOT_API_URL` (beim Build): Fragen
 *   gehen an den kleinen Vermittler unter `worker/` (Cloudflare Worker), der
 *   den KI-Schlüssel kapselt. Bei einem Fehler fällt der Assistent
 *   automatisch auf die regelbasierten Antworten zurück.
 *
 * Wichtig: Die Adresse ist öffentlich sichtbar (jede Webseite ist das) – sie
 * ist KEIN Geheimnis. Der API-Schlüssel selbst liegt ausschließlich im Worker.
 */
const API_URL = (process.env.NEXT_PUBLIC_CHATBOT_API_URL ?? "").trim();

export const isRemoteEnabled = API_URL.length > 0;

const MAX_TURNS = 10;
const TIMEOUT_MS = 20000;

/** Wandelt Platzhalter wie [[KONTAKT]] aus KI-Antworten in Schaltflächen um. */
function parseRemoteText(raw: string): BotReply {
  const actions: ChatAction[] = [];
  const text = raw
    .replace(/\[\[([A-ZÄÖÜ]+)\]\]/g, (_match, key: string) => {
      const action = actionPlaceholders[key];
      if (action && !actions.some((a) => a.href === action.href)) actions.push(action);
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  return { text, actions: actions.length > 0 ? actions : undefined };
}

async function askRemote(history: ChatTurn[]): Promise<BotReply> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-MAX_TURNS) }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { reply?: unknown };
    if (typeof data.reply !== "string" || data.reply.trim() === "") throw new Error("Leere Antwort");
    return parseRemoteText(data.reply);
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Liefert die Antwort auf die letzte Besucherfrage.
 * `history` enthält das bisherige Gespräch inklusive der neuen Frage.
 */
export async function getReply(history: ChatTurn[]): Promise<BotReply> {
  const question = history[history.length - 1]?.content ?? "";

  if (!isRemoteEnabled) return answerQuestion(question);

  try {
    return await askRemote(history);
  } catch {
    const fallback = answerQuestion(question);
    return {
      ...fallback,
      text: `Der KI-Assistent ist gerade nicht erreichbar. Ich antworte daher mit den hinterlegten Informationen:\n\n${fallback.text}`,
    };
  }
}
