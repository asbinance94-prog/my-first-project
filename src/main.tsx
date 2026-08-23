import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { setRepository } from "@/lib/db/repository";
import { indexedDbRepository } from "@/lib/db/indexeddb";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/print.css";

// The storage adapter is chosen once, here — swapping it for a server-backed
// repository is the only change the rest of the app would need.
setRepository(indexedDbRepository);

// HashRouter keeps deep links working on static hosts (GitHub Pages) that
// cannot rewrite unknown paths to index.html.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
