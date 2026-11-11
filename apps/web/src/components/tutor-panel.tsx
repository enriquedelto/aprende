"use client";
import { useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { sendMessageAction, startConversationAction } from "@/actions/learn";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { errorText } from "@/lib/errors";

type Msg = { role: "user" | "assistant"; content: string };

/**
 * Socratic tutor. It guides with questions and hints and does not hand over the answer; talking
 * to it never counts as evidence of mastery, which is said in the panel itself.
 */
export function TutorPanel({ conceptId, itemId, quote }: { conceptId: string; itemId?: string | null; quote?: string | null }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const conversation = useRef<string | null>(null);

  const send = async () => {
    const mine = text.trim();
    if (!mine || busy) return;
    setBusy(true);
    setText("");
    setMessages((m) => [...m, { role: "user", content: mine }]);
    try {
      conversation.current ??= await startConversationAction(conceptId, itemId, quote);
      const r = await sendMessageAction(conversation.current, mine);
      setMessages((m) => [...m, { role: "assistant", content: r.content }]);
    } catch (e) {
      toast.error(errorText(e));
      setMessages((m) => m.slice(0, -1));
      setText(mine);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Tutor" className="space-y-3 rounded-card border border-line bg-card p-4">
      <div>
        <h2 className="text-lg font-semibold">Tutor</h2>
        <p className="text-sm text-ink-2">Te guía con preguntas y pistas; no da la respuesta. Lo que habléis aquí no cuenta como prueba de que lo sabes.</p>
      </div>
      {quote ? <blockquote className="border-l-4 border-mark pl-3 text-sm text-ink-2">{quote}</blockquote> : null}
      <div className="space-y-2" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-8 rounded-xl bg-accent-soft px-3 py-2" : "mr-8 rounded-xl bg-paper-2 px-3 py-2"}>
            <Markdown text={m.content} />
          </div>
        ))}
        {busy ? <Loader2 className="size-4 animate-spin text-ink-3" /> : null}
      </div>
      <div className="flex items-end gap-2">
        <Textarea
          aria-label="Mensaje para el tutor"
          className="min-h-11"
          rows={1}
          placeholder="Cuenta qué has intentado o dónde te atascas"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button size="icon" aria-label="Enviar" disabled={busy || !text.trim()} onClick={send}>
          <Send />
        </Button>
      </div>
    </section>
  );
}
