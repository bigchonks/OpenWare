import type { Openware } from "@openware/tool-sdk";
import { Image } from "lucide-solid";
import { Show } from "solid-js";
import type { DrawnObject } from "../../../model/objects.ts";
import { takesPicture } from "../../../model/picture-in-place.ts";
import type { Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import { requestPictureFor } from "../state.ts";
import "./placeholder-pictures.css";

/** The slide editor's keys that press a button instead while it has the focus. */
const PRESSING_KEYS: ReadonlySet<string> = new Set(["Enter", " "]);

/** The icon inside an empty content or picture placeholder that asks for a picture to put there. */
export function PlaceholderPictures(props: {
	openware: Openware;
	session: Session;
	object: DrawnObject;
}) {
	const keepKey = (event: KeyboardEvent) => {
		if (PRESSING_KEYS.has(event.key)) event.stopPropagation();
	};
	return (
		<Show when={takesPicture(props.object)}>
			<button
				type="button"
				class="placeholder-pictures"
				aria-label={t("insert.pictures")}
				title={t("insert.pictures")}
				// Else the slide editor would take the press for one on the placeholder.
				on:mousedown={(event) => event.stopPropagation()}
				on:keydown={keepKey}
				onClick={() => void requestPictureFor(props, props.object.name)}
			>
				<Image size={28} strokeWidth={1.5} aria-hidden="true" />
			</button>
		</Show>
	);
}
