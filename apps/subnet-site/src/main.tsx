import "@fontsource-variable/inter";
import { render } from "solid-js/web";
import { App } from "./app.tsx";
import "./tokens.css";
import "./styles/base.css";
import "./styles/apps.css";
import "./styles/spec.css";
import "./styles/overview.css";
import "./styles/owner.css";
import "./styles/guides.css";

const root = document.getElementById("root");
if (root !== null) render(() => <App />, root);
