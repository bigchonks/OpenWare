import { connect } from "@suite/tool-sdk";
import { render } from "solid-js/web";
import { AccountPanel } from "./features/account/index.ts";
import { InspectPanel } from "./features/inspect/index.ts";
import "./main.css";

const suite = await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(
		() => (
			<main>
				<h1>Example</h1>
				<InspectPanel suite={suite} />
				<AccountPanel suite={suite} />
			</main>
		),
		root,
	);
}
