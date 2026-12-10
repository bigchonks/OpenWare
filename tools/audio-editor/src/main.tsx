import { connect } from "@openware/tool-sdk";
import { trackSession } from "@openware/tool-sdk/headless";
import { render } from "solid-js/web";
import { Frame } from "./app/frame.tsx";
import { createSession } from "./headless.ts";
import { connectSession } from "./model/command.ts";
import "./main.css";

const openware = await connect();
// The interface runs every command through the tool's session, which records each one.
connectSession(trackSession(createSession()));
const root = document.getElementById("root");

if (root !== null) {
	render(() => <Frame openware={openware} />, root);
	requestAnimationFrame(() => root.setAttribute("data-drawn", ""));
}
