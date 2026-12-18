"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { MessageCircle, Send, X } from "lucide-react";
import { company } from "@/config/company";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { getReply, isRemoteEnabled } from "@/lib/chatbot/provider";
import { greetingReply } from "@/lib/chatbot/rules";
import type { BotReply, ChatAction, ChatTurn } from "@/lib/chatbot/types";

type Message = {
  id: number;
  role: "user" | "bot";
  text: string;
  actions?: ChatAction[];
  suggestions?: string[];
};

const MAX_INPUT_LENGTH = 500;

function ActionLink({ action, onNavigate }: { action: ChatAction; onNavigate: () => void }) {
  const className =
    "inline-flex min-h-[44px] items-center rounded-full border border-brand-amber/60 bg-brand-amber/10 px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-brand-amber hover:text-anthracite-950";
  // Interne Sprungmarken per Next-Link (funktioniert auch von Unterseiten aus),
  // Telefon/E-Mail als normale Links.
  if (action.href.startsWith("/")) {
    return (
      <Link href={action.href} onClick={onNavigate} className={className}>
        {action.label}
      </Link>
    );
  }
  return (
    <a href={action.href} onClick={onNavigate} className={className}>
      {action.label}
    </a>
  );
}

/**
 * Schwebender Chat-Assistent. Bewusst unaufdringlich: kleiner runder Button
 * unten rechts, das Fenster öffnet sich nur auf Klick, hat keinen
 * Hintergrund-Schleier und sperrt weder Scrollen noch Fokus der Seite.
 */
export function Chatbot() {
  const reducedMotion = useReducedMotion();
  const panelId = useId();
  const inputId = useId();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);

  const nextId = useRef(1);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const addBotMessage = useCallback((reply: BotReply) => {
    setMessages((prev) => [...prev, { id: nextId.current++, role: "bot", ...reply }]);
  }, []);

  // Begrüßung beim ersten Öffnen.
  useEffect(() => {
    if (open && messages.length === 0) addBotMessage(greetingReply);
  }, [open, messages.length, addBotMessage]);

  // Fokus beim Öffnen: Tastatur-/Maus-Geräte → Eingabefeld; Touch-Geräte →
  // Fenster selbst (sonst springt sofort die Bildschirmtastatur auf).
  useEffect(() => {
    if (!open) return;
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    (finePointer ? inputRef.current : panelRef.current)?.focus({ preventScroll: true });
  }, [open]);

  // Nur das Nachrichtenfeld scrollt nach unten – nie die Seite.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    log.scrollTo({ top: log.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
  }, [messages, pending, reducedMotion]);

  const closePanel = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) launcherRef.current?.focus({ preventScroll: true });
  }, []);

  const send = useCallback(
    async (rawText: string) => {
      const text = rawText.trim().slice(0, MAX_INPUT_LENGTH);
      if (!text || pending) return;

      const history: ChatTurn[] = [
        ...messages.map<ChatTurn>((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.text,
        })),
        { role: "user", content: text },
      ];

      setMessages((prev) => [...prev, { id: nextId.current++, role: "user", text }]);
      setInput("");
      setPending(true);

      try {
        // Kurze Denkpause nur im regelbasierten Modus – wirkt natürlicher.
        const [reply] = await Promise.all([
          getReply(history),
          isRemoteEnabled || reducedMotion ? Promise.resolve() : new Promise((r) => setTimeout(r, 350)),
        ]);
        addBotMessage(reply);
      } catch {
        addBotMessage({
          text: `Das hat leider nicht geklappt. Bitte versuchen Sie es erneut oder rufen Sie uns an: ${company.phoneDisplay}.`,
        });
      } finally {
        setPending(false);
      }
    },
    [messages, pending, reducedMotion, addBotMessage]
  );

  const lastBotId = [...messages].reverse().find((m) => m.role === "bot")?.id;

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={`Chat mit dem Assistenten von ${company.name}`}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                closePanel(true);
              }
            }}
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-border/20 bg-surface shadow-card outline-none",
              "inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] h-[min(34rem,calc(100dvh-9rem))]",
              "sm:inset-x-auto sm:bottom-[calc(6rem+env(safe-area-inset-bottom))] sm:right-6 sm:w-[24rem]"
            )}
          >
            {/* Kopfzeile */}
            <div className="flex items-center justify-between gap-3 border-b border-border/15 px-4 py-3">
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-text">Digitaler Assistent</p>
                <p className="truncate text-xs text-text/60">{company.name}</p>
              </div>
              <button
                type="button"
                onClick={() => closePanel(true)}
                aria-label="Chat schließen"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text/70 transition-colors hover:text-brand-amber"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Nachrichten */}
            <div
              ref={logRef}
              role="log"
              aria-live="polite"
              aria-label="Gesprächsverlauf"
              className="scrollbar-thin flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4"
            >
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={cn("flex flex-col gap-2", message.role === "user" ? "items-end" : "items-start")}
                >
                  <div
                    className={cn(
                      "max-w-[88%] whitespace-pre-line break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                      message.role === "user"
                        ? "rounded-br-md bg-brand-amber text-anthracite-950"
                        : "rounded-bl-md border border-border/15 bg-background text-text"
                    )}
                  >
                    {message.text}
                  </div>

                  {message.role === "bot" && message.actions && message.actions.length > 0 && (
                    <div className="flex max-w-[95%] flex-wrap gap-2">
                      {message.actions.map((action) => (
                        <ActionLink key={action.href + action.label} action={action} onNavigate={() => closePanel(false)} />
                      ))}
                    </div>
                  )}

                  {/* Vorschläge nur unter der jeweils letzten Antwort. */}
                  {message.role === "bot" &&
                    message.id === lastBotId &&
                    !pending &&
                    message.suggestions &&
                    message.suggestions.length > 0 && (
                      <div className="flex max-w-[95%] flex-wrap gap-2">
                        {message.suggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => send(suggestion)}
                            className="min-h-[36px] rounded-full border border-border/25 px-3 py-1.5 text-left text-xs text-text/80 transition-colors hover:border-brand-amber hover:text-brand-amber"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              ))}

              {pending && (
                <div className="flex items-start">
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-border/15 bg-background px-4 py-3">
                    <span className="sr-only">Der Assistent schreibt …</span>
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text/50" aria-hidden="true" />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text/50 [animation-delay:150ms]" aria-hidden="true" />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text/50 [animation-delay:300ms]" aria-hidden="true" />
                  </div>
                </div>
              )}
            </div>

            {/* Eingabe */}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                send(input);
              }}
              className="border-t border-border/15 px-3 pb-2 pt-3"
            >
              <div className="flex items-center gap-2">
                <label htmlFor={inputId} className="sr-only">
                  Ihre Frage
                </label>
                <input
                  id={inputId}
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  maxLength={MAX_INPUT_LENGTH}
                  autoComplete="off"
                  placeholder="Ihre Frage …"
                  className="min-h-[44px] min-w-0 flex-1 rounded-full border border-border/25 bg-background px-4 text-base text-text placeholder:text-text/40"
                />
                <button
                  type="submit"
                  disabled={pending || input.trim() === ""}
                  aria-label="Nachricht senden"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-amber text-anthracite-950 transition-opacity disabled:opacity-40"
                >
                  <Send className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 px-1 text-[11px] leading-snug text-text/55">
                {isRemoteEnabled ? (
                  <>
                    Automatischer Assistent, keine verbindliche Auskunft. Ihre Eingaben werden zur Beantwortung an einen
                    externen KI-Dienst übertragen – bitte geben Sie keine persönlichen Daten ein. Mehr in der{" "}
                    <Link href="/datenschutz/" onClick={() => closePanel(false)} className="underline">
                      Datenschutzerklärung
                    </Link>
                    .
                  </>
                ) : (
                  <>Automatischer Assistent, keine verbindliche Auskunft. Ihre Eingaben werden nicht gespeichert oder übertragen.</>
                )}
              </p>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        ref={launcherRef}
        type="button"
        onClick={() => (open ? closePanel(false) : setOpen(true))}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={open ? "Chat schließen" : "Chat öffnen: Fragen zu Leistungen, Einsatzgebiet und Kontakt"}
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-amber text-anthracite-950 shadow-glow transition-transform hover:scale-105 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:right-6"
      >
        {open ? <X className="h-6 w-6" aria-hidden="true" /> : <MessageCircle className="h-6 w-6" aria-hidden="true" />}
      </button>
    </>
  );
}
