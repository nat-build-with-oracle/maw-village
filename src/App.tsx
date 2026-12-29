import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Village, type Somebody } from "./world/Village";
import { places } from "./world/places";
import { TerminalPanel } from "./components/TerminalPanel";
import {
  ApiError, backendOrigin, clearBackendOrigin, fetchFleet, mixedContentBlocked,
  operatorToken, send, setBackendOrigin, setOperatorToken, toFleet,
  type Fleet, type RawSession,
} from "./lib/api";
import { find, span } from "./lib/find";
import { useDevice } from "./lib/look";
import { FleetSocket, type SocketState } from "./lib/socket";
import { doingLine, question } from "./lib/terminal-text";

const POLL_MS = 5000;
/** a page nobody looks at closes its line after this long, and the server rests too */
const QUIET_MS = 5000;
/** for so long somebody who stopped counts as "just finished" */
const FRESH_MIN = 15;
const NOBODY: Fleet = { agents: [], sessions: 0, shells: 0 };

/** What stands between this page and the fleet. */
type Door = "asking" | "open" | "key" | "wrong" | "refused" | "silent" | "mixed";

const DOORS: Record<Exclude<Door, "open">, { title: string; words: string }> = {
  asking: { title: "Knocking…", words: "Asking the computer who is there." },
  key: { title: "This computer wants its key", words: "It answers, but shows its villagers only to whoever has the key." },
  wrong: { title: "That key does not fit", words: "The computer answers and does not know the key stored here. Copy it again from the file on that computer." },
  refused: { title: "This page is not let in", words: "The computer answers, but not to this page. Its server has to be started with --allow-origin and the address of this page." },
  silent: { title: "No answer", words: "Either nothing runs at this address, or the browser does not let the page reach it. Is “maw herdr serve” running there, and is this address allowed?" },
  mixed: { title: "The browser forbids it", words: "This page came over HTTPS and the address is plain HTTP on another computer. Give the server an HTTPS address, for example with “tailscale serve”." },
};

/** Why it did not go, in a sentence, and that nothing is lost. */
function reason(error: unknown): string {
  const code = error instanceof ApiError ? error.code || String(error.status) : error instanceof Error ? error.message : "";
  switch (code) {
    case "target_blocked": return "It waits with a question and takes only an answer to that. Your words are still here.";
    case "composer_not_empty": return "Somebody has begun to write in its terminal. Your words are still here.";
    case "target_not_found": case "target_changed": case "target_not_agent": return "It is no longer in that place. Your words are still here.";
    case "operator_token_required": case "operator_token_required_for_writes": case "401": return "The key does not fit this computer. Nothing was sent.";
    case "busy": return "One answer is still on its way.";
    case "send_failed": return "The computer could not press that key. Look at the terminal and try again.";
    case "closed": return "No line to the computer just now. Look at the terminal before you try again.";
    case "silent": return "The computer has not said whether it arrived. Look at the terminal before you try again.";
    default: return error instanceof ApiError
      ? `The computer said no: ${error.message}. Your words are still here.`
      : "No answer from the computer. Look at the terminal before you send it again; your words are still here.";
  }
}

const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

export default function App() {
  const [fleet, setFleet] = useState<Fleet>(NOBODY);
  const [door, setDoor] = useState<Door>(() => mixedContentBlocked() ? "mixed" : "asking");
  const [heard, setHeard] = useState<number | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [openTarget, setOpenTarget] = useState<string | null>(null);
  const [visit, setVisit] = useState<string | null>(null);
  const [streaming, setStreaming] = useState<SocketState>("connecting");
  const [notice, setNotice] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"none" | "host" | "token">("none");
  const [reconnectKey, setReconnectKey] = useState(0);
  const [query, setQuery] = useState("");
  const [doings, setDoings] = useState<Record<string, { line: string; minutes: number | null }>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [now, setNow] = useState(Date.now);
  const night = useDevice("(prefers-color-scheme: dark)");
  const still = useDevice("(prefers-reduced-motion: reduce)");
  const socketRef = useRef<FleetSocket | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<string | null>(null);
  const streamingRef = useRef<SocketState>("connecting");
  /** since when somebody is in a state, as far as this page has seen it itself */
  const seen = useRef(new Map<string, { status: string; at: number | null }>());
  const statuses = useRef(new Map<string, string>());

  const flash = useCallback((message: string) => {
    setNotice(message);
    setTimeout(() => setNotice(current => (current === message ? null : current)), 4000);
  }, []);

  const take = useCallback((next: Fleet) => {
    const before = seen.current, at = Date.now();
    seen.current = new Map(next.agents.map(({ target, status }) => {
      const was = before.get(target);
      return [target, was?.status === status ? was : { status, at: was ? at : null }];
    }));
    statuses.current = new Map(next.agents.map(agent => [agent.target, agent.status]));
    setNow(at);
    setFleet(current => same(current, next) ? current : next);
    setHeard(at);
    setDoor("open");
  }, []);

  const poll = useCallback(async (signal: AbortSignal) => {
    if (mixedContentBlocked()) { setDoor("mixed"); return; }
    try {
      const next = await fetchFleet(signal);
      if (!signal.aborted) take(next);
    } catch (error) {
      if (signal.aborted) return;
      const status = error instanceof ApiError ? error.status : 0;
      setDoor(status === 401 ? (operatorToken() ? "wrong" : "key") : status === 403 ? "refused" : "silent");
    }
  }, [take]);

  // While the line is open the server tells; without one, this asks.
  useEffect(() => {
    if (streaming === "open") return;
    const controller = new AbortController();
    const ask = () => { if (!document.hidden) void poll(controller.signal); };
    ask();
    const id = setInterval(ask, POLL_MS);
    return () => { controller.abort(); clearInterval(id); };
  }, [poll, reconnectKey, streaming === "open"]);

  useEffect(() => {
    if (mixedContentBlocked()) return;
    const socket = new FleetSocket({
      onSessions: sessions => take(toFleet(sessions as RawSession[])),
      onPreviews: data => setDoings(current => {
        const next = { ...current };
        for (const [target, screen] of Object.entries(data)) {
          const { what, minutes } = doingLine(screen);
          next[target] = { line: statuses.current.get(target) === "blocked" ? question(screen)?.ask ?? "" : what, minutes };
        }
        return same(current, next) ? current : next;
      }),
      onCapture: (target, content) => { if (target === openRef.current) setDetail(content); },
      onState: state => {
        // the server is silent while nothing changes, so its last word was when the line broke
        if (streamingRef.current === "open" && state !== "open") setHeard(Date.now());
        streamingRef.current = state;
        setStreaming(state);
      },
      onError: () => { /* what it costs is seen elsewhere: a name without a line, a field without a word */ },
    });
    socketRef.current = socket;
    void socket.connect();
    return () => { socket.close(); socketRef.current = null; };
  }, [reconnectKey, take]);

  // Nobody looks: the line is closed and the server reads no terminals. Back again: at once.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, quiet = false;
    const turn = () => {
      clearTimeout(timer);
      if (document.hidden) timer = setTimeout(() => { quiet = true; socketRef.current?.close(); streamingRef.current = "connecting"; setStreaming("connecting"); }, QUIET_MS);
      else if (quiet) { quiet = false; setReconnectKey(key => key + 1); }
    };
    document.addEventListener("visibilitychange", turn);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", turn); };
  }, []);

  const agents = fleet.agents;
  const open = agents.find(agent => agent.target === openTarget) ?? null;
  useEffect(() => {
    openRef.current = openTarget;
    setDetail(null);
    socketRef.current?.select(openTarget ?? "");
  }, [openTarget, reconnectKey]);

  // The server reads at most 16 terminals: whoever waits first, then who works.
  // The same list is not asked for twice, and nobody is asked for because a mouse passes by.
  const wanted = useMemo(() => [
    ...agents.filter(agent => agent.status === "blocked"),
    ...agents.filter(agent => agent.status === "working"),
  ].map(agent => agent.target).slice(0, 16).join("\n"), [agents]);
  useEffect(() => { socketRef.current?.subscribePreviews(wanted ? wanted.split("\n") : []); }, [wanted, reconnectKey]);

  const working = agents.filter(agent => agent.status === "working").length;
  const waiting = useMemo(() => agents.filter(agent => agent.status === "blocked").map(agent => agent.target), [agents]);
  const fresh = agents.some(agent => agent.status === "done");

  // The crop grows by the minute, and only while there is something to grow.
  useEffect(() => {
    if (!working && !fresh) return;
    const id = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 60_000);
    return () => clearInterval(id);
  }, [working > 0, fresh]);

  const people = useMemo(() => agents.map((agent): Somebody => {
    const doing = doings[agent.target], since = agent.since ?? seen.current.get(agent.target)?.at ?? null;
    const minutes = since !== null ? Math.max(0, Math.floor((now - since) / 60_000)) : null;
    if (agent.status === "working") {
      const at = agent.since !== null ? minutes : doing?.minutes ?? minutes;
      return { agent, line: doing?.line || agent.topic || "at work", time: at ? span(at) : "", minutes: at ?? 0, rank: 2 };
    }
    if (agent.status === "blocked") return { agent, line: doing?.line || "waits for you", time: "", minutes: 0, rank: 1 };
    const just = agent.status === "done" && minutes !== null && minutes < FRESH_MIN;
    return { agent, line: just ? "just finished" : "", time: "", minutes: 0, rank: just ? 3 : 4 };
  }), [agents, doings, now]);
  // Most words of the server change nothing one can see; then nothing is drawn.
  const kept = useRef(people);
  if (!same(kept.current, people)) kept.current = people;

  const roster = agents.map(agent => agent.target).sort().join("\n");
  const origin = backendOrigin();
  const seats = useMemo(() => places(roster ? roster.split("\n") : [], origin ?? "here"), [roster, origin]);

  const found = useMemo(() => find(agents, query), [roster, agents, query]);
  const shownFound = useRef(found);
  if (!same([shownFound.current], [found])) shownFound.current = found;

  const show = useCallback((target: string) => { setOpenTarget(target); setVisit(null); }, []);
  const shut = useCallback(() => {
    const target = openRef.current;
    setOpenTarget(null); setVisit(null);
    // back to where one was, for whoever goes by keyboard
    if (target) document.querySelector<HTMLElement>(".tag[data-open]")?.focus({ preventScroll: true });
  }, []);
  const nextWaiting = () => {
    const target = waiting[(waiting.indexOf(openTarget ?? "") + 1) % waiting.length];
    if (target) { setOpenTarget(target); setVisit(target); }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement;
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); setSheet("none"); searchRef.current?.select(); return; }
      if (event.key === "Escape") {
        if (sheet !== "none") setSheet("none");
        else if (event.target === searchRef.current) { if (query) setQuery(""); else searchRef.current?.blur(); }
        else if (openTarget) shut();
        else setQuery("");
        return;
      }
      if (typing || sheet !== "none" || event.metaKey || event.ctrlKey || event.altKey) return;
      // the key that opens a field is not its first letter
      if (event.key === "/") { event.preventDefault(); searchRef.current?.select(); }
      if (event.key === "h") { event.preventDefault(); setSheet("host"); }
      if (event.key === "t") { event.preventDefault(); setSheet("token"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTarget, sheet, query, shut]);

  /** Another server or another key: whoever stood here belongs to the old one. */
  const begin = () => {
    setSheet("none"); setFleet(NOBODY); setDoings({}); setOpenTarget(null); setHeard(null);
    seen.current = new Map();
    setDoor(mixedContentBlocked() ? "mixed" : "asking");
    setReconnectKey(key => key + 1);
  };

  const lost = agents.length > 0 && door !== "open" && door !== "asking";
  const sign = door !== "open" ? DOORS[door]
    : agents.length ? null
      : { title: "Nobody is here yet", words: `The computer answers, but no agent runs on it${fleet.shells ? ` (${fleet.shells} open terminal${fleet.shells > 1 ? "s" : ""} without one)` : ""}. As soon as one starts, it moves in here.` };

  return (
    <div className="app" data-lost={lost || undefined}>
      <div className="stage">
        {agents.length > 0 && (
          <Village
            people={kept.current}
            seats={seats}
            found={shownFound.current}
            visit={visit}
            open={openTarget}
            night={night}
            still={still}
            asleep={lost}
            onOpen={show}
          />
        )}
      </div>

      {sign && (door !== "asking" || !agents.length) && (
        <section className="door" role="status">
          <h2>{lost ? "No word from the computer" : sign.title}</h2>
          {lost && heard && <p>What you see is from {new Date(heard).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. {sign.title}.</p>}
          <p>{sign.words}</p>
          {door !== "asking" && door !== "open" && (
            <p className="door-ways">
              {(door === "key" || door === "wrong") && <button type="button" onClick={() => setSheet("token")}>Enter the key</button>}
              <button type="button" onClick={() => setSheet("host")}>Choose the computer</button>
            </p>
          )}
        </section>
      )}

      <header className="hud" data-solid="">
        <h1>Oracle Village</h1>
        <dl className="tally">
          <div><dt>Villagers</dt><dd>{agents.length}</dd></div>
          <div><dt>Work</dt><dd>{working}</dd></div>
          <div data-alert={waiting.length > 0 || undefined}>
            <dt>Wait</dt>
            <dd>{waiting.length ? <button type="button" onClick={nextWaiting} aria-label={`${waiting.length} wait for you, go to the next one`}>{waiting.length}</button> : 0}</dd>
          </div>
        </dl>
        <div className="finder">
          <input
            ref={searchRef}
            className="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing && found?.length === 1) show(found[0]);
            }}
            placeholder="Find a villager"
            spellCheck={false}
            autoComplete="off"
            aria-label="Find a villager by name, team, state or folder"
          />
          {found && <output>{found.length === 0 ? "nobody" : found.length === 1 ? "Enter opens" : `${found.length} found`}</output>}
        </div>
        <div className="link" data-stream={streaming === "open" ? "open" : door === "open" || door === "asking" ? "connecting" : "closed"}>
          <i className="lamp" aria-hidden="true" />
          <span>{streaming === "open" ? "live" : door === "open" || door === "asking" ? "opening" : "offline"}</span>
          <span className="link-host">{origin ?? "same origin"}</span>
        </div>
        <button type="button" onClick={() => setSheet("host")}>Host</button>
        <button type="button" onClick={() => setSheet("token")}>Key</button>
      </header>

      <footer className="legend" data-solid="">
        <span><i className="swatch" style={{ background: "#5fbf4a" }} /> works</span>
        <span><i className="swatch" style={{ background: "#e05b3c" }} /> waits for you</span>
        <span><i className="swatch" style={{ background: "#f0c24b" }} /> finished, come and see</span>
        <span><i className="swatch" style={{ background: "#9fd17a" }} /> rests</span>
        <span className="build" title="build">{__BUILD_ID__}</span>
      </footer>

      {open && (
        <TerminalPanel
          key={open.target}
          agent={open}
          content={detail}
          hasKey={!!operatorToken()}
          draft={drafts[open.target] ?? ""}
          onDraft={text => setDrafts(all => ({ ...all, [open.target]: text }))}
          onClose={shut}
          onSend={text => send(open.target, text).then(() => {
            // what was typed since then stays
            setDrafts(all => all[open.target] === text ? { ...all, [open.target]: "" } : all);
            return null;
          }, reason)}
          onAnswer={key => (socketRef.current?.answer(open.target, key) ?? Promise.reject(new Error("closed"))).then(() => null, reason)}
          onKey={() => setSheet("token")}
        />
      )}

      {notice && <p className="notice" role="status">{notice}</p>}

      {sheet !== "none" && (
        <div className="scrim" onClick={event => { if (event.target === event.currentTarget) setSheet("none"); }}>
          <section className="sheet" role="dialog" aria-modal="true" aria-label={sheet === "host" ? "Where is the fleet?" : "The key"}>
            {sheet === "host" ? (
              <form onSubmit={event => {
                event.preventDefault();
                const value = String(new FormData(event.currentTarget).get("host") ?? "");
                try { if (value.trim()) setBackendOrigin(value); else clearBackendOrigin(); }
                catch { flash("That is not an address."); return; }
                begin();
              }}>
                <h2>Where is the fleet?</h2>
                <p>The address of a running <code>maw herdr serve</code>. Empty means the computer this page came from.</p>
                <input name="host" defaultValue={origin ?? ""} placeholder="https://studio.your-tailnet.ts.net" autoFocus spellCheck={false} autoCapitalize="none" aria-label="Address" />
                <button type="submit">Go there</button>
              </form>
            ) : (
              <form onSubmit={event => {
                event.preventDefault();
                setOperatorToken(String(new FormData(event.currentTarget).get("token") ?? ""));
                begin();
              }}>
                <h2>The key</h2>
                <p>The contents of the key file on that computer. Most servers want it to look, all of them to talk back. It is kept in this browser and goes only to <code>{origin ?? "the computer this page came from"}</code>.</p>
                <input name="token" type="password" defaultValue={operatorToken() ?? ""} placeholder="contents of ~/.maw-herdr-token" autoFocus autoComplete="off" aria-label="Key" />
                <button type="submit">Keep it</button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
