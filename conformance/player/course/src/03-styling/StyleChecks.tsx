import { useEffect, useRef, useState } from "react";
import { Checks } from "../shared/Checks.tsx";

const VARIABLES = [
  "--parameter-ink",
  "--parameter-bg",
  "--parameter-muted",
  "--parameter-faint",
  "--parameter-line",
  "--parameter-wash",
  "--parameter-serif",
  "--parameter-sans",
  "--parameter-mono",
  "--parameter-radius",
  "--parameter-gap",
  "--parameter-text",
];

export default function StyleChecks() {
  const here = useRef<HTMLDivElement>(null);
  const [defined, setDefined] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!here.current) return;
    const style = getComputedStyle(here.current);
    setDefined(Object.fromEntries(VARIABLES.map((name) => [name, style.getPropertyValue(name).trim() !== ""])));
  }, []);
  return (
    <div ref={here}>
      <Checks results={VARIABLES.map((name) => [`\`${name}\` is defined`, defined[name]])} />
    </div>
  );
}
