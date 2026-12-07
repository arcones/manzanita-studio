import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { CreatorDashboard } from "./CreatorDashboard.js";
import { isDemoRoute } from "./routes.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isDemoRoute() ? <App /> : <CreatorDashboard />}
  </StrictMode>,
);
