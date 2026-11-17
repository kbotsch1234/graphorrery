import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initTheme } from "./engine/theme";
import { installScrollbarAutoHide } from "./ui/scrollbars";
import { App } from "./App";
import "./styles.css";

initTheme();
installScrollbarAutoHide();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
