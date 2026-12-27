import {
	freePartPath,
	OFFICE_RELATIONSHIPS,
	type OfficePackage,
	relationshipTo,
	withContentType,
	withPart,
} from "./package.ts";
import { booleanAttribute, element, findChild, type XmlElement } from "./xml.ts";

/** What the sound of a transition is called when it starts none. */
export const NO_SOUND = "No Sound";
export const STOP_SOUND = "Stop Previous Sound";

/** The p:sndAc that stops the sound before. */
export const STOPPING: XmlElement = element("p:sndAc", {}, [element("p:endSnd")]);

/** A sound to embed, with the name that the file gives it. */
export interface Sound {
	readonly name: string;
	readonly bytes: Uint8Array;
}

/** The name of the sound that a p:sndAc starts, or what else it does with sounds. */
export function soundName(action: XmlElement | undefined): string {
	const started = findChild(action, "p:stSnd/p:snd");
	if (started !== undefined) return (started.attributes.name ?? "").replace(/\.wav$/i, "");
	return action === undefined ? NO_SOUND : STOP_SOUND;
}

/** Whether a p:sndAc starts a sound, and does not only stop the one before. */
export function startsSound(action: XmlElement | undefined): boolean {
	return findChild(action, "p:stSnd") !== undefined;
}

/** Whether a p:sndAc plays its sound over and over. */
export function loopsSound(action: XmlElement | undefined): boolean {
	return booleanAttribute(findChild(action, "p:stSnd"), "loop") ?? false;
}

function startingAction(sound: XmlElement, loop: boolean): XmlElement {
	return element("p:sndAc", {}, [element("p:stSnd", { loop: loop ? 1 : undefined }, [sound])]);
}

/** A p:sndAc whose sound plays over and over, or once. One that starts none stays as it is. */
export function withLoop(action: XmlElement | undefined, loop: boolean): XmlElement | undefined {
	const sound = findChild(action, "p:stSnd/p:snd");
	return sound === undefined ? action : startingAction(sound, loop);
}

function isSameFile(part: unknown, bytes: Uint8Array): boolean {
	if (part === bytes) return true;
	if (!(part instanceof Uint8Array) || part.length !== bytes.length) return false;
	return part.every((byte, index) => byte === bytes[index]);
}

/** The package with a sound among its parts, once however many slides use it, and where it is. */
function storedSound(
	pack: OfficePackage,
	bytes: Uint8Array,
): { pack: OfficePackage; path: string } {
	const known = [...pack.parts].find(
		([path, part]) => path.endsWith(".wav") && isSameFile(part, bytes),
	);
	if (known !== undefined) return { pack, path: known[0] };
	const path = freePartPath(pack, "ppt/media/audio", ".wav");
	return { pack: withContentType(withPart(pack, path, bytes), path, "audio/x-wav"), path };
}

/** Embeds a sound for the slide at `slide`. Gives the p:sndAc that starts it there. */
export function embedSound(
	pack: OfficePackage,
	slide: string,
	{ name, bytes }: Sound,
	loop: boolean,
): { pack: OfficePackage; action: XmlElement } {
	const stored = storedSound(pack, bytes);
	const related = relationshipTo(stored.pack, slide, {
		type: `${OFFICE_RELATIONSHIPS}/audio`,
		target: stored.path,
		isExternal: false,
	});
	const attributes = { "xmlns:r": OFFICE_RELATIONSHIPS, "r:embed": related.id, name };
	return { pack: related.pack, action: startingAction(element("p:snd", attributes), loop) };
}
