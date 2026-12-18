/** Ein Link/Button, den der Assistent unter einer Antwort anbietet. */
export type ChatAction = {
  label: string;
  /** Interner Pfad ("/#kontakt"), "tel:", "mailto:" oder eine Web-Adresse. */
  href: string;
};

/** Eine Antwort des Assistenten (Text immer als reiner Text, nie als HTML). */
export type BotReply = {
  text: string;
  actions?: ChatAction[];
  /** Vorschläge für Folgefragen (erscheinen als kleine Schaltflächen). */
  suggestions?: string[];
};

/** Ein Gesprächsbeitrag, wie er an einen optionalen KI-Dienst gesendet wird. */
export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};
