import { connect } from "@openware/tool-sdk";
import { render } from "solid-js/web";
import "./main.css";

await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(
		() => (
			<main>
				<h1>PDF toolkit</h1>
			</main>
		),
		root,
	);
}
