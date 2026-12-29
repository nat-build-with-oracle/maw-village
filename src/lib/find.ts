import type { Agent, PaneStatus } from "./api";

/** The states in words that say what to do. */
export const WORDS: Record<PaneStatus, string> = {
  working: "works", blocked: "waits for you", done: "finished, come and see", idle: "rests", unknown: "no word",
};

const plain = (text: string) => text.normalize("NFC").toLowerCase();

/** Everybody who has every word of the search in the name, the team, the folder, the state, the topic or the computer. */
export function find(agents: Agent[], query: string): string[] | null {
  const needles = plain(query).split(/\s+/).filter(Boolean);
  if (!needles.length) return null;
  return agents.filter(agent => {
    const all = plain([agent.title, agent.name, agent.team, agent.folder, agent.agent, agent.status, WORDS[agent.status], agent.topic, agent.host]
      .filter(Boolean).join(" "));
    return needles.every(needle => all.includes(needle));
  }).map(agent => agent.target);
}

export function span(minutes: number): string {
  return minutes < 60 ? `${Math.max(1, Math.floor(minutes))} min` : `${Math.floor(minutes / 60)} h`;
}
