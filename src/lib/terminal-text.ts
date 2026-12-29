// What a coding agent's screen says, for people: the control sequences off, common
// credentials masked (best effort, not a guarantee), the status footer left out.
const ANSI = /[\u001b\u009b][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[a-zA-Z\d]*)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-ntqry=><~]))/g;
/** a line that is only drawn: ───── */
const RULE = /^[\s\u2500-\u257f]+$/;

export function redactTerminal(content: string): string {
  return content.replace(ANSI, "")
    .replace(/\r/g, "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/((?:token|password|secret|api[_-]?key)\s*[=:]\s*)[^\s"']+/gi, "$1[redacted]")
    .replace(/(Bearer\s+)[\w.\-]+/gi, "$1[redacted]")
    .replace(/\b(?:sk-|ghp_|github_pat_)[\w-]{12,}/g, "[redacted]");
}

/** The lines above an agent's prompt: from there down stand its status lines, keys and helpers, not its work. */
function above(content: string): string[] {
  const lines = redactTerminal(content).split("\n").map(line => line.trimEnd());
  const prompt = lines.findLastIndex(line => /^\s*\u276f/.test(line));
  const top = prompt < 0 ? lines : lines.slice(0, prompt);
  return top.some(line => line.trim() && !RULE.test(line)) ? top : lines;
}

export function work(content: string): string {
  const lines = above(content);
  while (lines.length && (!lines.at(-1)!.trim() || RULE.test(lines.at(-1)!))) lines.pop();
  return lines.join("\n");
}

const VERBS: Record<string, string> = {
  Read: "Reading", Edit: "Editing", Update: "Editing", MultiEdit: "Editing", Write: "Writing", NotebookEdit: "Editing",
  Grep: "Searching", Glob: "Looking for files", Search: "Searching", Bash: "Running a command", BashOutput: "Watching a command",
  Fetch: "Reading a page", WebFetch: "Reading a page", WebSearch: "Searching the web", Task: "Directing helpers",
  Agent: "Directing helpers", Workflow: "Directing a team", TodoWrite: "Planning", Skill: "Using a skill",
};
const FILES = /^(Read|Edit|Update|MultiEdit|Write|NotebookEdit)$/;

/** Its last sentence or step, and for how many minutes it has been at it (null: the screen does not say). */
export function doingLine(content: string): { what: string; minutes: number | null } {
  const lines = above(content).map(line => line.trim());
  const spinner = lines.findLastIndex(line => /\u2026\s*\((?:\d+[hms]\s*)+/.test(line));
  const time = spinner < 0 ? null : lines[spinner].slice(lines[spinner].lastIndexOf("("));
  const part = (unit: string) => Number(time?.match(new RegExp(`(\\d+)${unit}\\b`))?.[1] ?? 0);
  const minutes = time === null ? null : part("h") * 60 + part("m");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (i === spinner || !/^[\u23fa\u25cf]\s/.test(lines[i])) continue;
    const step = lines[i].slice(1).trim(), call = /^([A-Z][A-Za-z]+)(?:\((.*?)\)?)?$/.exec(step);
    if (!call) return { what: step.replace(/\s+/g, " ").slice(0, 90), minutes };
    const verb = VERBS[call[1]] ?? call[1], file = FILES.test(call[1]) && /[/.]/.test(call[2] ?? "")
      ? call[2].split(/[/\\]/).at(-1)!.split(/[\s,]/)[0] : "";
    return { what: [verb, file].filter(Boolean).join(" "), minutes };
  }
  // a short piece of a screen may hold only the tail of a step
  return { what: lines.some(line => /^\u23bf\s+Running\u2026/.test(line)) ? "Running a command" : "", minutes };
}

export interface Question { ask: string; about: string; choices: { key: string; words: string }[] }

/**
 * The question somebody waits with: the last list on its screen that counts
 * 1, 2, 3 …, and the words that stand above it. A numbered list further up is
 * only something it wrote, so nothing but the last one is ever offered.
 */
export function question(content: string): Question | null {
  const lines = redactTerminal(content).split("\n").map(line => line.replace(/[│┃]/g, " ").trimEnd());
  const choices: Question["choices"] = [];
  let top = -1;
  for (let i = lines.length - 1, gap = 0, below = 0; i >= 0; i--) {
    const found = /^\s*(?:[❯>]\s*)?(\d)\.\s+(.+)$/.exec(lines[i]);
    if (!found) {
      if (choices.length ? ++gap > 4 : lines[i].trim() && ++below > 8) return null;
      continue;
    }
    if (choices.length && Number(found[1]) !== Number(choices[0].key) - 1) return null;
    choices.unshift({ key: found[1], words: found[2].trim() });
    gap = 0;
    if (found[1] === "1") { top = i; break; }
  }
  if (top < 0 || choices.length < 2) return null;
  const words: string[] = [];
  for (let i = top - 1; i >= 0 && words.length < 12; i--) {
    if (/^\s*[⏺●]/.test(lines[i]) || (RULE.test(lines[i]) && lines[i].trim())) break;
    if (lines[i].trim()) words.unshift(lines[i].trim());
  }
  return { ask: words.at(-1) ?? "", about: words.slice(0, -1).join("\n"), choices };
}
