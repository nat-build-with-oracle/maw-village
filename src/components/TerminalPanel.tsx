import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { WORDS } from "../lib/find";
import { question, redactTerminal, work } from "../lib/terminal-text";
import type { Agent } from "../lib/api";

/**
 * The villager's letter box. Reading the pane and writing back to it are the
 * same panel, because in practice you always do the second right after the
 * first. Whoever waits shows its question here, with its answers to press.
 */
export function TerminalPanel({ agent, content, hasKey, draft, onDraft, onClose, onSend, onAnswer, onKey }: {
  agent: Agent;
  content: string | null;
  hasKey: boolean;
  /** the words not yet sent to this one; each villager has its own */
  draft: string;
  onDraft: (text: string) => void;
  onClose: () => void;
  /** both settle with a plain sentence when the server said no */
  onSend: (text: string) => Promise<string | null>;
  onAnswer: (key: string) => Promise<string | null>;
  onKey: () => void;
}) {
  const scroller = useRef<HTMLPreElement>(null);
  const pinned = useRef(true);
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  const waits = agent.status === "blocked";
  const asked = waits && content !== null ? question(content) : null;
  const closed = !hasKey || agent.readOnly;

  // A finger did not ask for the keyboard, and whoever waits is answered with a press.
  useEffect(() => { if (!waits && matchMedia("(pointer: fine)").matches) field.current?.focus(); }, []);

  useLayoutEffect(() => {
    const node = scroller.current;
    if (node && pinned.current) node.scrollTop = node.scrollHeight;
  }, [content, asked?.choices.length]);

  // An answer is on its way until the villager has stopped waiting with this question.
  const [answered, setAnswered] = useState<string | null>(null);
  const standing = asked ? asked.about + asked.ask + asked.choices.map(choice => choice.words).join() : null;

  const tell = async (doing: Promise<string | null>, yes: string) => {
    setBusy(true); setSaid(null);
    const no = await doing;
    if (!here.current) return no;
    setBusy(false);
    setSaid({ text: no ?? yes, bad: no !== null });
    return no;
  };

  return (
    <aside className="panel" aria-label={`Terminal of ${agent.title}`}>
      <header className="panel-head">
        <div>
          <h2>{agent.title}</h2>
          <p className="panel-sub">
            <span className="panel-status" data-status={agent.status}>{WORDS[agent.status]}</span>
            <span>{agent.agent ?? "no engine"}</span>
            {agent.host && <span>on {agent.host}</span>}
          </p>
          {agent.topic && <p className="panel-topic">{agent.topic}</p>}
        </div>
        <button type="button" className="panel-close" onClick={onClose} aria-label="Close">✕</button>
      </header>

      <p className="panel-path">{agent.cwd ?? agent.target}</p>

      <pre
        className="panel-body"
        ref={scroller}
        tabIndex={0}
        onScroll={event => {
          const node = event.currentTarget;
          pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
        }}
      >
        {content === null ? "waiting for output…" : waits ? redactTerminal(content).trimEnd() : work(content)}
      </pre>

      {asked && (
        <section className="asks" aria-label="Its question">
          <h3>{asked.ask || "It asks you"}</h3>
          {asked.choices.map(({ key, words }) => (
            <button
              key={key}
              type="button"
              disabled={closed || busy || answered === standing}
              onClick={() => {
                const now = standing;
                setAnswered(now);
                void tell(onAnswer(key), `Answered: ${key}. ${words}`).then(no => { if (no && here.current) setAnswered(null); });
              }}
            >
              <b>{key}</b><span>{words}</span>
            </button>
          ))}
        </section>
      )}

      {said && <p className="said" data-bad={said.bad || undefined} role="status">{said.text}</p>}

      {agent.readOnly
        ? <p className="said">It lives on another computer. This page can show it, not talk to it.</p>
        : !hasKey
          ? <p className="said">To answer or to write, this page needs the key of that computer. <button type="button" onClick={onKey}>Enter the key</button></p>
          : <form
              className="panel-compose"
              onSubmit={event => {
                event.preventDefault();
                const text = draft;
                if (!text.trim() || busy) return;
                void tell(onSend(text), "Sent.");
              }}
            >
              <input
                ref={field}
                value={draft}
                onChange={event => onDraft(event.target.value)}
                placeholder={asked ? "It wants one of the answers above first" : "Say something to this villager"}
                autoComplete="off"
                spellCheck={false}
                aria-label={`Write to ${agent.title}`}
              />
              <button type="submit" disabled={busy || !draft.trim()}>{busy ? "Sending" : "Send"}</button>
            </form>}
    </aside>
  );
}
