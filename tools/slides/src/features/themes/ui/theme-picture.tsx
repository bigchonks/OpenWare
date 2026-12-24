import { createEffect, For } from "solid-js";
import { requestFont } from "../../../model/request-font.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { t } from "../../../text.ts";
import type { ThemeLook } from "../state.ts";
import "./theme-picture.css";

/** A sample slide in a theme: its background, letters in its heading font, and its accents. */
export function ThemePicture(props: { look: ThemeLook }) {
	const family = () => `"${fontFamily(props.look.heading)}", sans-serif`;
	createEffect(() => requestFont(fontFamily(props.look.heading)));
	return (
		<span
			class="theme-picture"
			aria-hidden="true"
			style={{ "background-color": props.look.background, color: props.look.text }}
		>
			<span style={{ "font-family": family() }}>{t("design.theme-sample")}</span>
			<span class="theme-picture__accents">
				<For each={props.look.accents}>
					{(accent) => (
						<span class="theme-picture__accent" style={{ "background-color": accent }} />
					)}
				</For>
			</span>
		</span>
	);
}
