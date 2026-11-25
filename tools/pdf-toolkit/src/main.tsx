import { connect } from "@suite/tool-sdk";
import { render } from "solid-js/web";
import { Frame } from "./app/frame.tsx";
import "./main.css";

const suite = await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(() => <Frame suite={suite} />, root);
}
