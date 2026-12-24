import type { JSX } from "solid-js";
import { t } from "../../../text.ts";
import { statusText } from "../state.ts";
import "./status-bar.css";

/** The bar along the bottom, which tells the current slide's position, with `children` as the buttons at its end. */
export function StatusBar(props: { children: JSX.Element }) {
	return (
		<footer class="status-bar">
			<p role="status" aria-label={t("status.name")}>
				{statusText()}
			</p>
			{props.children}
		</footer>
	);
}
