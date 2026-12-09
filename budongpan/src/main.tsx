import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { ErrorBoundary } from "./App";
import "./styles.css";
import { captureSource } from "./source";
import { registerSW } from "./pwa";

// www.budongpan.com 으로 들어오면 budongpan.com 으로 보내요.
if (location.hostname.startsWith("www.")) {
  location.replace(location.href.replace("//www.", "//"));
} else {
  captureSource();
  registerSW();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
