import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";

export const MIN_THUMBNAIL = 120;
export const MAX_THUMBNAIL = 360;
const DEFAULT_THUMBNAIL = 180;

const [thumbnailSize, setThumbnailSize] = createSignal(DEFAULT_THUMBNAIL);

export { thumbnailSize };

/** Setting the Thumbnail size slider, which makes every page's picture smaller or larger. */
export const commands: Commands = {
	"previews.size": {
		run({ size }) {
			const value = Number(size);
			if (!(value >= MIN_THUMBNAIL && value <= MAX_THUMBNAIL))
				throw new Error(`${String(size)} is not a Thumbnail size the slider allows.`);
			setThumbnailSize(value);
		},
	},
};
