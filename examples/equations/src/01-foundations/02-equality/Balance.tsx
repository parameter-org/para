// The two sides of an equation, set out as the pans of a balance.
export default function Balance({ left, right }: { left: string; right: string }) {
  const pan = {
    flex: 1,
    padding: "0.9rem 1rem",
    border: "1px solid currentColor",
    borderRadius: 12,
    textAlign: "center" as const,
  };
  return (
    <p style={{ display: "flex", alignItems: "center", gap: "0.8rem", fontFamily: "ui-monospace, monospace" }}>
      <span style={pan}>{left}</span>
      <span aria-hidden="true">=</span>
      <span style={pan}>{right}</span>
    </p>
  );
}
