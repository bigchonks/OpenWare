import { render } from "solid-js/web";
import { App } from "./app.tsx";
import "./tokens.css";
import "./styles.css";

const root = document.getElementById("root");
if (root !== null) render(() => <App />, root);
