import { connect } from "@openware/tool-sdk";
import { render } from "solid-js/web";
import { t } from "./text.ts";
import "./main.css";

await connect();
const root = document.getElementById("root");

if (root !== null) {
	render(
		() => (
			<main>
				<h1>{t("tool.name")}</h1>
			</main>
		),
		root,
	);
}
