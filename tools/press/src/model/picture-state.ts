import type { PressPicture } from "@openware/tool-sdk/headless";
import { croppedPicture } from "./crop-mode.ts";
import type { Drawing } from "./drawing.ts";
import { mirroredBox, pictureBox } from "./picture-crop.ts";

/** What the Format Picture pane shows of a picture, or null for other objects. */
export function pictureState(drawing: Drawing): PressPicture | null {
	if (drawing.kind !== "picture") return null;
	const { left, width } = mirroredBox(pictureBox(drawing), drawing);
	const { effects, transparency } = drawing.look;
	return {
		cropping: croppedPicture() === drawing.name,
		pictureWidth: width,
		offsetX: left + (width - drawing.width) / 2,
		brightness: effects.brightness,
		saturation: effects.saturation,
		transparency,
	};
}
