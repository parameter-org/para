import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchLinks } from "./links";
import "./app.css";
import "./mathml.css";

const root = document.querySelector<HTMLElement>(".app");
if (!root) throw new Error("index.html has no .app element.");
watchLinks();
createRoot(root).render(<App />);
