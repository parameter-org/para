import { useEffect } from "react";

export default function Later({ onShown }: { onShown: () => void }) {
  useEffect(onShown, []);
  return null;
}
