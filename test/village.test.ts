import { describe, expect, test } from "bun:test";
import { toFleet, type RawSession } from "../src/lib/api";
import { find } from "../src/lib/find";
import { doingLine, question, work } from "../src/lib/terminal-text";
import { assign, spot } from "../src/world/places";

const old: RawSession[] = [
  { name: "bGFi/dzE", label: "lab/river-watch", windows: [
    { index: 1, name: "claude", active: true, agent: "claude", cwd: "/work/river", status: "working" },
    { index: 2, name: "claude", active: false, agent: "claude", cwd: "/work/river", status: "done" },
    { index: 3, name: "w1:p3", active: false, status: "unknown" }] },
  { name: "bGFi/dzI", label: "lab/แม่บ้าน", windows: [{ index: 1, name: "claude", active: false, agent: "claude", cwd: "/work/homekeeper-oracle", status: "blocked" }] },
  { name: "bGFi/dzM", windows: [{ index: 1, name: "claude", active: false, agent: "claude", cwd: "/work/tide-oracle/", status: "idle" }] },
];

describe("names", () => {
  test("an older server: space, then folder; a second one is told apart; a bare shell is nobody", () => {
    const fleet = toFleet(old);
    expect(fleet.agents.map(a => a.title)).toEqual(["river-watch", "river-watch 2", "แม่บ้าน", "tide-oracle"]);
    expect(fleet.shells).toBe(1);
  });
  test("a newer server: its name, topic, computer and time", () => {
    const [agent] = toFleet([{ name: "x", label: "studio/team", host: "studio", windows: [{ index: 7, name: "otter", active: false, agent: "claude", status: "working", topic: "the third cover", since: 1000, readOnly: true }] }]).agents;
    expect(agent).toMatchObject({ title: "otter", topic: "the third cover", host: "studio", since: 1_000_000, readOnly: true });
  });
});

test("finding: name, team, state and folder, Thai too", () => {
  const { agents } = toFleet(old);
  const names = (query: string) => find(agents, query)?.map(target => agents.find(a => a.target === target)!.title);
  expect(names("แม่บ้าน")).toEqual(["แม่บ้าน"]);
  expect(names("HOMEKEEPER")).toEqual(["แม่บ้าน"]);
  expect(names("river works")).toEqual(["river-watch"]);
  expect(names("blocked")).toEqual(["แม่บ้าน"]);
  expect(names("nobody")).toEqual([]);
  expect(names("  ")).toBeUndefined();
});

describe("the terminal", () => {
  const foot = ["────────", "❯ ", "────────", "  ctx 70%", "  auto mode on"];
  test("says the step and the minutes, not the footer", () => {
    expect(doingLine(["● Read(drafts/plan.md)", "  ⎿  12 lines", "✻ Kneading… (1h 14m 3s · ↓ 1k tokens)", ...foot].join("\n"))).toEqual({ what: "Reading plan.md", minutes: 74 });
    expect(work(["● All good.", "", ...foot].join("\n"))).toBe("● All good.");
  });
  const menu = [" Do you want to proceed?", " ❯ 1. Yes", "   2. Yes, and do not ask again", "      for this folder", "   3. No"];
  test("the question is the last list, with the words above it", () => {
    const asked = question(["● My plan:", "  1. bake", "  2. eat", "● Bash(git push)", "────", " Bash command", "", "   git push", "", ...menu, "", " Esc to cancel"].join("\n"))!;
    expect(asked.ask).toBe("Do you want to proceed?");
    expect(asked.about).toBe("Bash command\ngit push");
    expect(asked.choices.map(c => c.key)).toEqual(["1", "2", "3"]);
  });
  test("no list, a cut list or a list long gone is no question", () => {
    expect(question("What now?\n❯ ")).toBeNull();
    expect(question("   2. Yes\n   3. No")).toBeNull();
    expect(question(["1. bake", "2. eat", ..."abcdefghi"].join("\n"))).toBeNull();
    expect(question(["1. bake", "x", "x", "x", "x", "x", "2. eat"].join("\n"))).toBeNull();
  });
  test("a key on the screen is masked", () => { expect(work("token=abcdef123")).toBe("token=[redacted]"); });
});

describe("places", () => {
  test("everybody stands alone, ring by ring", () => {
    const seen = Array.from({ length: 121 }, (_, n) => spot(n));
    expect(new Set(seen.map(String)).size).toBe(121);
    expect(Math.max(...seen.flat().map(Math.abs))).toBe(5);
  });
  test("others come and go, nobody moves", () => {
    const first = assign(["a", "b", "c"], {}), gone = assign(["a", "c"], first), back = assign(["a", "b", "c", "d"], gone);
    expect(back).toEqual({ a: 0, b: 1, c: 2, d: 3 });
    expect(assign(["a", "c", "e"], gone)).toEqual({ a: 0, c: 2, e: 1 });
  });
});
