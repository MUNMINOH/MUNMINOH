import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

// www.budongpan.com 으로 들어오면 budongpan.com 으로 보내요.
if (location.hostname.startsWith("www.")) {
  location.replace(location.href.replace("//www.", "//"));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
