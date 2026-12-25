import type { PressRange } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { addPicture } from "./add-picture.ts";
import type { Change } from "./edit-text.ts";
import { type InlinePicture, inlinePicture } from "./inline-picture.ts";
import { replaceWithRuns } from "./insert-runs.ts";
import { newObject } from "./new-object.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { storyAt } from "./places.ts";
import type { ReadyPicture } from "./ready-picture.ts";
import { element, type XmlElement } from "./xml.ts";

/** A picture and the size in points that it gets. */
interface SizedPicture {
	readonly picture: ReadyPicture;
	readonly size: { readonly width: number; readonly height: number };
}

/** Puts pictures one after another in line in place of a range, and selects them. `format` is what a command chose at the cursor for text typed there. */
export function insertPictures(
	document: OpenDocument,
	range: PressRange,
	pictures: readonly SizedPicture[],
	format: XmlElement | null,
): Change {
	const { part } = storyAt(document, range.in);
	const placed: InlinePicture[] = [];
	let { pack } = document;
	for (const { picture, size } of pictures) {
		const added = addPicture(pack, part, picture);
		const identity = newObject(document, t("pictures.name"), placed.length + 1);
		pack = added.pack;
		placed.push({ identity, blip: added.blip, ...size });
	}
	const change = replaceWithRuns(openDocument(pack), range, format, (look) =>
		placed.map((each) => element("w:r", {}, [look ?? [], inlinePicture(each)].flat())),
	);
	const names = placed.map(({ identity }) => identity.name);
	return { pack: change.pack, selection: { kind: "objects", names } };
}
