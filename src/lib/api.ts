// Which server this page talks to, and who gets the key:
//
//   nothing chosen      → the server of this very computer on the public page, else the page's own origin
//   ?host=…  in a link  → a link may name a server; the person is asked before the page goes there
//   the key             → belongs to the one server it was typed for, and goes to no other
//
// Everything below talks to `maw herdr serve`: /api/sessions, /api/agents,
// /api/capture, /api/send, /api/wake, and the /ws socket.

const STORAGE_KEY = "maw-host";
const TOKEN_KEY = "maw-token";
/** the server the key was typed for */
const TOKEN_HOST_KEY = "maw-token-host";
/** where "maw herdr serve" stands on one's own computer */
const HOME = "http://localhost:3456";

export type PaneStatus = "working" | "idle" | "blocked" | "done" | "unknown";

export interface Agent {
  target: string;
  session: string;
  window: number;
  name: string;
  agent: string | null;
  folder: string | null;
  /** what a person calls it; two of one name are told apart */
  title: string;
  /** the space it lives in */
  team: string | null;
  /** what it is about, when the server says so */
  topic: string | null;
  /** the computer it lives on, when it is another one */
  host: string | null;
  /** since when it is in this state (ms), when the server says so */
  since: number | null;
  /** the server shows it and takes no words for it */
  readOnly: boolean;
  cwd: string | null;
  status: PaneStatus;
  active: boolean;
}

export interface Fleet {
  agents: Agent[];
  sessions: number;
  /** open terminals with nobody in them; they are no villagers */
  shells: number;
}

const win = () => (typeof window === "undefined" ? null : window);
const store = () => {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
};

/** A key from before it was tied to a server belongs to the one that is chosen now, not to one that a link names later. */
function tieKey(): void {
  const all = store();
  if (all?.getItem(TOKEN_KEY) && !all.getItem(TOKEN_HOST_KEY)) all.setItem(TOKEN_HOST_KEY, httpBase());
}

/** A link names a server in ?host=. Naming is not choosing: the person is asked, and then it is taken off the address. */
function adoptHostParam(): void {
  const location = win()?.location;
  if (!location) return;
  const params = new URLSearchParams(location.search);
  const host = params.get("host");
  if (host === null) return;
  if (host.trim() === "") store()?.removeItem(STORAGE_KEY);
  else {
    try {
      const origin = normalizeOrigin(host);
      const asked = `A link asks this page to connect to\n\n${origin}\n\nConnect only to a computer of your own.\nต่อเฉพาะเครื่องของคุณเอง`;
      if (origin === httpBase() || win()?.confirm(asked)) store()?.setItem(STORAGE_KEY, origin);
    } catch { /* unparseable ?host= is ignored */ }
  }
  params.delete("host");
  const query = params.toString();
  win()?.history.replaceState({}, "", `${location.pathname}${query ? `?${query}` : ""}${location.hash}`);
}

export function normalizeOrigin(input: string): string {
  const trimmed = input.trim();
  // A bare host:port is the common thing to paste, and new URL() rejects it.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return new URL(withScheme).origin;
}

export function backendOrigin(): string | null {
  const isPublic = win()?.location.hostname.endsWith(".buildwithoracle.com");
  return store()?.getItem(STORAGE_KEY) ?? (isPublic ? HOME : null);
}

export function setBackendOrigin(input: string): void {
  store()?.setItem(STORAGE_KEY, normalizeOrigin(input));
}

export function clearBackendOrigin(): void {
  store()?.removeItem(STORAGE_KEY);
}

/** the key for the server that is chosen now; nothing when it was typed for another one */
export function operatorToken(): string | null {
  return store()?.getItem(TOKEN_HOST_KEY) === httpBase() ? store()?.getItem(TOKEN_KEY) ?? null : null;
}

export function setOperatorToken(token: string): void {
  if (token.trim()) { store()?.setItem(TOKEN_KEY, token.trim()); store()?.setItem(TOKEN_HOST_KEY, httpBase()); }
  else { store()?.removeItem(TOKEN_KEY); store()?.removeItem(TOKEN_HOST_KEY); }
}

function httpBase(): string {
  return backendOrigin() ?? win()?.location.origin ?? HOME;
}

tieKey();
adoptHostParam();

export function socketURL(path: string): string {
  const url = new URL(path, httpBase());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

/**
 * A page served over HTTPS cannot reach an http:// LAN backend. Saying so is
 * the whole fix, because no retry will ever succeed and the browser's own
 * console message does not reach the operator.
 */
export function mixedContentBlocked(): boolean {
  const origin = backendOrigin();
  if (!origin || win()?.location.protocol !== "https:") return false;
  const url = new URL(origin);
  if (url.protocol !== "http:") return false;
  const host = url.hostname.toLowerCase();
  const loopback = host === "localhost" || host === "::1" || host === "[::1]"
    || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
  return !loopback;
}

/**
 * Chrome's Private Network Access blocks a public HTTPS page from reaching a
 * private or loopback address unless the request opts in. Without this the
 * fetch is refused in the browser and never reaches the server at all — which
 * looks exactly like a backend that is down, except nothing appears in its
 * access log. god sets the same field; dropping it is why this looked offline
 * against a server that was answering.
 */
export function addressSpace(): "loopback" | "local" | undefined {
  const origin = backendOrigin();
  if (!origin) return undefined;
  const host = new URL(origin).hostname.toLowerCase();
  if (host === "localhost" || host === "[::1]" || host === "::1"
    || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return "loopback";
  if (host.endsWith(".local") || /^10\./.test(host) || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return "local";
  return undefined;
}

export class ApiError extends Error {
  /** code: the server's own word for it, such as target_blocked */
  constructor(message: string, readonly status: number, readonly code = "") { super(message); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = operatorToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const space = addressSpace();
  const request: RequestInit & { targetAddressSpace?: "loopback" | "local" } = { ...init, headers };
  if (space) request.targetAddressSpace = space;
  const response = await fetch(new URL(path, httpBase()), request);
  if (!response.ok) {
    const said = await response.json().catch(() => null) as { error?: string; detail?: string } | null;
    throw new ApiError(said?.detail ?? `${path} failed`, response.status, said?.error);
  }
  return response.json() as Promise<T>;
}

export interface RawWindow {
  index: number; name: string; active: boolean;
  cwd?: string; status?: string; agent?: string;
  // newer servers only; an older one simply does not send them
  topic?: string; since?: number; readOnly?: boolean;
}
export interface RawSession { name: string; label?: string; host?: string; windows: RawWindow[]; source?: string }

function paneStatus(value: string | undefined): PaneStatus {
  return value === "working" || value === "idle" || value === "blocked" || value === "done"
    ? value : "unknown";
}

/**
 * The folder is what an operator actually recognises. Session names arrive
 * base64url-encoded from herdr, so the checkout path is the only human-readable
 * identity available; a worktree keeps its slug, which is the useful half.
 */
function folderOf(cwd: string | undefined): string | null {
  if (!cwd) return null;
  const base = cwd.replace(/\/+$/, "").split("/").pop() ?? "";
  return base || null;
}

/**
 * What a person calls it: its own name, else the name of its space, else its
 * folder. An older server puts the engine or the pane's number where the name
 * belongs; neither is a name.
 */
function titleOf(team: string | null, window: RawWindow): string {
  const name = window.name?.trim();
  const own = name && name !== window.agent?.trim() && !/^\w+:p\w+$/.test(name) ? name : null;
  return own ?? team ?? folderOf(window.cwd) ?? name ?? "nameless";
}

/** Shared by the HTTP fetch and the socket, so both produce identical agents. */
export function toFleet(sessions: RawSession[]): Fleet {
  const agents: Agent[] = [], names = new Map<string, number>();
  let shells = 0;
  for (const session of sessions) {
    // "server/space": the space is the half a person knows
    const team = session.label?.split("/").slice(1).join("/").trim() || null;
    for (const window of session.windows ?? []) {
      if (!window.agent?.trim()) { shells++; continue; }
      const title = titleOf(team, window), again = (names.get(title) ?? 0) + 1;
      names.set(title, again);
      agents.push({
        target: `${session.name}:${window.index}`,
        session: session.name,
        window: window.index,
        name: window.name,
        agent: window.agent.trim(),
        folder: folderOf(window.cwd),
        title: again > 1 ? `${title} ${again}` : title,
        team,
        topic: window.topic?.trim() || null,
        host: session.host?.trim() || null,
        since: typeof window.since === "number" && window.since > 0 ? window.since * 1000 : null,
        readOnly: window.readOnly === true,
        cwd: window.cwd ?? null,
        status: paneStatus(window.status),
        active: !!window.active,
      });
    }
  }
  return { agents, sessions: sessions.length, shells };
}

export async function fetchFleet(signal?: AbortSignal): Promise<Fleet> {
  return toFleet(await call<RawSession[]>("/api/sessions", { signal }));
}

export async function send(target: string, text: string): Promise<void> {
  await call("/api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target, text }),
  });
}
