import { useEffect, useState } from "react";

// Below the sticky header, so a heading counts once it reaches reading position.
const READING_LINE_PX = 160;

/** The id of the section currently being read. The last section wins at the bottom of the page. */
export function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(" ");

  useEffect(() => {
    const targets = key.split(" ").filter(Boolean);
    const update = () => {
      const root = document.documentElement;
      const atBottom = window.scrollY > 0 && window.innerHeight + window.scrollY >= root.scrollHeight - 2;
      const passed = targets.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= READING_LINE_PX);
      setActive((atBottom ? targets.at(-1) : passed.at(-1) ?? targets[0]) ?? null);
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [key]);

  return active;
}
