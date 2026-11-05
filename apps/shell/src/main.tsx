import { render } from "solid-js/web";
import { App } from "./app.tsx";
import { watchReleases } from "./releases.ts";
import "./styles.css";

watchReleases();
const root = document.getElementById("root");
if (root !== null) render(() => <App />, root);
