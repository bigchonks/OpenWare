import "@fontsource-variable/inter";
import "./styles/tokens.css";
import "./styles/index.css";
import { render } from "solid-js/web";
import { App } from "./app.tsx";
import { watchReleases } from "./releases.ts";
import { stages } from "./services/progress.ts";

watchReleases();
void stages.load();
const root = document.getElementById("root");
if (root !== null) render(() => <App />, root);
