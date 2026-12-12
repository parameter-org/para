import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Checks, type Result } from "../shared/Checks.tsx";
import css from "./probe.css";
import dot from "./dot.svg";
import data from "./data.json";

const Later = lazy(() => import("./Later.tsx"));

function loads(src: string): Promise<boolean> {
  return new Promise((done) => {
    const image = new Image();
    image.onload = () => done(image.naturalWidth > 0);
    image.onerror = () => done(false);
    image.src = src;
  });
}

export default function FileChecks() {
  const probe = useRef<HTMLSpanElement>(null);
  const [applied, setApplied] = useState<Result>();
  const [media, setMedia] = useState<Result>();
  const [markdownImage, setMarkdownImage] = useState<Result>();
  const [later, setLater] = useState<Result>();
  useEffect(() => {
    if (probe.current) setApplied(getComputedStyle(probe.current).getPropertyValue("--conformance-probe").trim() === "applied");
    void loads(dot).then(setMedia);
    const shown = document.querySelector<HTMLImageElement>('img[alt="Parameter conformance dot"]');
    if (!shown) setMarkdownImage(false);
    else void loads(shown.currentSrc || shown.src).then(setMarkdownImage);
  }, []);
  return (
    <>
      <span ref={probe} className="conformance-probe" />
      <Checks
        results={[
          ["a stylesheet's default export is its text", typeof css === "string" && css.includes("conformance-probe")],
          ["an imported stylesheet is applied to the page", applied],
          ["JSON's default export is its value", data.answer === 42],
          ["a media file's default export is an address that loads", typeof dot === "string" ? media : false],
          ["a Markdown image of a course file loads", markdownImage],
          ["`import()` of a component loads it", later],
        ]}
      />
      <Suspense fallback={null}>
        <Later onShown={() => setLater(true)} />
      </Suspense>
    </>
  );
}
