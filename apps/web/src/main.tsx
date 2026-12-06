import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { MetaDashboard } from "./MetaDashboard.js";
import { isDemoRoute } from "./routes.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isDemoRoute() ? <App /> : <MetaDashboard />}
  </StrictMode>,
);
