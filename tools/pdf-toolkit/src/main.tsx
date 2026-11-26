import { connect } from "@suite/tool-sdk";
import { trackSession } from "@suite/tool-sdk/headless";
import { render } from "solid-js/web";
import { Frame } from "./app/frame.tsx";
import { createSession } from "./headless.ts";
import "./main.css";

const suite = await connect();
const session = trackSession(createSession());
const root = document.getElementById("root");

if (root !== null) {
	render(() => <Frame suite={suite} session={session} />, root);
}
