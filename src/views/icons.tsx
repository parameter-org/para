// The few icons the app draws, in the manner of the system's own: a 16-point grid, one
// stroke weight, the current text colour.

const frame = {
  width: 16,
  height: 16,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export function TodayIcon() {
  return (
    <svg {...frame}>
      <path d="M8 1.75l1.9 3.85 4.25.62-3.08 3 .73 4.23L8 11.46 4.2 13.45l.73-4.23-3.08-3 4.25-.62z" />
    </svg>
  );
}

export function StatsIcon() {
  return (
    <svg {...frame}>
      <path d="M2.5 13.5h11M4.5 11V8M8 11V4.5M11.5 11V6.5" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg {...frame}>
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}

export function GearIcon() {
  return (
    <svg {...frame}>
      <circle cx="8" cy="8" r="2.25" />
      <path d="M8 1.75v1.5M8 12.75v1.5M14.25 8h-1.5M3.25 8h-1.5M12.42 3.58l-1.06 1.06M4.64 11.36l-1.06 1.06M12.42 12.42l-1.06-1.06M4.64 4.64 3.58 3.58" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg {...frame}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

/** A course's progress, as a pie that fills as its topics are learned. */
export function Pie({ fraction }: { fraction: number }) {
  const f = Math.max(0, Math.min(1, fraction));
  const angle = f * 2 * Math.PI;
  const x = 8 + 4.5 * Math.sin(angle);
  const y = 8 - 4.5 * Math.cos(angle);
  return (
    <svg {...frame} strokeWidth={1.5}>
      <circle cx="8" cy="8" r="6.25" />
      {f >= 1 ? (
        <circle cx="8" cy="8" r="4.5" fill="currentColor" stroke="none" />
      ) : f > 0 ? (
        <path d={`M8 8V3.5A4.5 4.5 0 0 ${f > 0.5 ? 1 : 0} 1 ${x} ${y}Z`} fill="currentColor" stroke="none" />
      ) : null}
    </svg>
  );
}
