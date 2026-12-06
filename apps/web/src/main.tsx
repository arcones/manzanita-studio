import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { MetaDashboard } from "./MetaDashboard.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {import.meta.env.MODE === "meta" ? <MetaDashboard /> : <App />}
  </StrictMode>,
);
