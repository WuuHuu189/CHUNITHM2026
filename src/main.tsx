import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/space-grotesk";
import App from "./App";
import "./styles.css";
import "./report.css";
import "./word-report.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
