import { memo, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Matrix4, Vector3 } from "three";
import { WORDS } from "../lib/find";
import type { Folk } from "./Village";

export type Tags = Map<string, HTMLButtonElement>;

/**
 * A name for everybody, lettered by the page: real buttons, in the order they
 * stand in the field, so Tab and a screen reader go from one to the next.
 */
export const Names = memo(function Names({ folk, tags, open, found, onOpen, onNear }: {
  folk: Folk[];
  tags: RefObject<Tags>;
  open: string | null;
  found: string[] | null;
  onOpen: (target: string) => void;
  onNear: (target: string | null, byKey?: boolean) => void;
}) {
  return (
    <div className="names" role="group" aria-label="Villagers">
      {folk.map(({ agent, line, time }) => (
        <button
          key={agent.target}
          ref={node => { if (node) tags.current.set(agent.target, node); else tags.current.delete(agent.target); }}
          type="button"
          className="tag"
          data-status={agent.status}
          data-pale={(found && !found.includes(agent.target)) || undefined}
          data-open={open === agent.target || undefined}
          title={[agent.title, agent.topic, agent.host && `on ${agent.host}`].filter(Boolean).join(" · ")}
          aria-label={[agent.title, WORDS[agent.status], line, time, agent.host && `on ${agent.host}`].filter(Boolean).join(", ")}
          onClick={() => onOpen(agent.target)}
          onFocus={event => onNear(agent.target, event.currentTarget.matches(":focus-visible") && outside(event.currentTarget))}
          onBlur={() => onNear(null)}
          onPointerEnter={event => { if (event.pointerType === "mouse") onNear(agent.target); }}
          onPointerLeave={event => { if (event.pointerType === "mouse") onNear(null); }}
        >
          <b>{short(agent.title)}</b>
          {line && <span><i>{line}</i>{time && <em>{time}</em>}</span>}
        </button>
      ))}
    </div>
  );
});

/** Tab may reach somebody the camera does not show; then it goes there. */
const outside = (tag: HTMLElement) => {
  const { left, right, top, bottom } = tag.getBoundingClientRect();
  return right < 0 || left > innerWidth || top < 40 || bottom > innerHeight;
};

/** The part of a name that tells it from the others; the whole one is in the title. */
const short = (title: string) => title.replace(/-oracle(?= \d+$|$)/, "").replace(/-\d+[a-z]{3}-[a-z]{3}\d{4}(?= \d+$|$)/, "") || title;

const GAP = 5;
interface Box { x: number; y: number; w: number; h: number }
const meet = (a: Box, b: Box) =>
  a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/**
 * Puts the names where their plots are, none over another. Whoever is looked at
 * comes first, then who waits, who works, who has just finished, and the rest.
 * A name that matters moves up when there is no room; the others step aside.
 * It counts only when the camera or the names have changed.
 */
export function Layout({ folk, tags, near, spacing }: { folk: Folk[]; tags: RefObject<Tags>; near: string | null; spacing: number }) {
  const invalidate = useThree(state => state.invalidate);
  const stale = useRef(true), seen = useRef(new Matrix4()), width = useRef(0);
  const sizes = useRef(new Map<string, [number, number]>());

  useLayoutEffect(() => { stale.current = true; invalidate(); }, [folk, near, invalidate]);
  useEffect(() => {
    // the names are measured again once their font is there
    void document.fonts?.ready.then(() => { stale.current = true; invalidate(); });
  }, [invalidate]);

  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!stale.current && view.equals(seen.current)) return;
    seen.current.copy(view);
    const at = new Vector3();
    const onScreen = (x: number, z: number) => {
      at.set(x, 0, z).applyMatrix4(view);
      return { x: (at.x + 1) / 2 * size.width, y: (1 - at.y) / 2 * size.height, ahead: at.z < 1 };
    };

    // a name may be a little wider than its plot; in steps, so that it is not measured anew all the time
    const middle = folk.length ? folk[Math.floor(folk.length / 2)] : null;
    const cell = middle ? Math.abs(onScreen(middle.x + spacing, middle.z).x - onScreen(middle.x, middle.z).x) : 0;
    const wide = Math.round(Math.min(190, Math.max(76, cell * 1.15)) / 12) * 12;
    if (wide !== width.current) {
      width.current = wide;
      stale.current = true;
      for (const tag of tags.current.values()) tag.style.setProperty("--wide", `${wide}px`);
    }
    if (stale.current) {
      sizes.current.clear();
      for (const { agent } of folk) {
        const tag = tags.current.get(agent.target);
        if (!tag) continue;
        if (!tag.style.getPropertyValue("--wide")) tag.style.setProperty("--wide", `${wide}px`);
      }
      for (const { agent } of folk) {
        const tag = tags.current.get(agent.target);
        if (tag) sizes.current.set(agent.target, [tag.offsetWidth, tag.offsetHeight]);
      }
      stale.current = false;
    }

    const placed: Box[] = [...document.querySelectorAll<HTMLElement>("[data-solid]")].map(solid => {
      const { left: x, top: y, width: w, height: h } = solid.getBoundingClientRect();
      return { x, y, w, h };
    });
    const waiting = folk.map(({ agent, x, z, rank }) => {
      const [w, h] = sizes.current.get(agent.target) ?? [0, 0], spot = onScreen(x, z + 1.35);
      return { target: agent.target, rank: agent.target === near ? 0 : rank, x: spot.x - w / 2, y: spot.y, w, h, middle: spot.x, ahead: spot.ahead };
    }).sort((a, b) => a.rank - b.rank || b.y - a.y || a.x - b.x);

    for (const { target, rank, middle: anchor, ahead, ...box } of waiting) {
      const tag = tags.current.get(target);
      if (!tag) continue;
      let shown = ahead && anchor > 0 && anchor < size.width && box.y > -box.h && box.y < size.height;
      if (shown) {
        // whole at the edge, not cut in two
        box.x = Math.min(Math.max(box.x, 4), size.width - box.w - 4);
        const top = box.y;
        for (let i = 0; rank < 3 && i < 12; i++) {
          const other = placed.find(one => meet(box, one));
          if (!other) break;
          box.y = other.y - box.h - GAP;
        }
        const clear = !placed.some(one => meet(box, one));
        shown = clear && (rank < 2 || top - box.y < box.h * 2.5);
        // nobody who waits or is looked at goes missing: at worst it stands in its own place
        if (!shown && rank < 2) { box.y = top; shown = true; }
      }
      tag.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`;
      tag.classList.toggle("aside", !shown);
      if (shown) placed.push(box);
    }
  });

  return null;
}
