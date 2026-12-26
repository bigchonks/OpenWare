import { connect } from "@openware/tool-sdk";
import { trackSession } from "@openware/tool-sdk/headless";
import { render } from "solid-js/web";
import { Frame } from "./app/frame.tsx";
import { createSession } from "./headless.ts";
import "./main.css";

const openware = await connect();
const session = trackSession(await createSession(openware));
const root = document.getElementById("root");

if (root !== null) {
	render(() => <Frame openware={openware} session={session} />, root);
}
