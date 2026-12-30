import { connect } from "@openware/tool-sdk";
import { render } from "solid-js/web";
import { Frame } from "./app/frame.tsx";
import "./main.css";

const openware = await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(() => <Frame openware={openware} />, root);
}
