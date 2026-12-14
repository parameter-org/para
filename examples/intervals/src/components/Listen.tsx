import { useKeys } from "parameter";
import { useRef, useState } from "react";
import "./Listen.css";

// Plays the notes one after another as sine tones. Frequencies are in hertz. The space
// bar plays them too, while the card this is on is the current one, unless `space` is
// false, as for several on one card.
export default function Listen({
  notes,
  label = "Play",
  space = true,
}: {
  notes: number[];
  label?: string;
  space?: boolean;
}) {
  const audio = useRef<AudioContext | null>(null);
  const [failed, setFailed] = useState(false);

  async function play() {
    try {
      audio.current ??= new AudioContext();
      const context = audio.current;
      if (context.state === "suspended") await context.resume();
      const start = context.currentTime + 0.05;
      notes.forEach((frequency, index) => {
        const at = start + index * 0.8;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        oscillator.connect(gain);
        gain.connect(context.destination);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.18, at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
        oscillator.start(at);
        oscillator.stop(at + 0.6);
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  useKeys((event) => {
    if (!space || event.key !== " ") return;
    void play();
    event.preventDefault();
  });

  return (
    <p>
      <button type="button" className="listen-play" onClick={play}>
        {label}
        {space ? (
          <>
            {" "}
            <kbd aria-hidden="true">space</kbd>
          </>
        ) : null}
      </button>
      {failed ? " Audio did not start." : null}
    </p>
  );
}
