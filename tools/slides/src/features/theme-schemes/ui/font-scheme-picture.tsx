import { FontSample } from "./font-sample.tsx";
import "./font-scheme-picture.css";

/** A font scheme as the names of its heading and body font, each written in itself. */
export function FontSchemePicture(props: { heading: string; body: string }) {
	return (
		<span class="font-scheme-picture" aria-hidden="true">
			<span class="font-scheme-picture__heading">
				<FontSample font={props.heading} text={props.heading} />
			</span>
			<FontSample font={props.body} text={props.body} />
		</span>
	);
}
