import type { FileOffer, Openware } from "@openware/tool-sdk";
import { batch } from "solid-js";
import { freeNumber } from "../../model/add-object.ts";
import { addReadyPicture } from "../../model/add-ready-picture.ts";
import { optionalText } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import { changeTransforms } from "../../model/change-transforms.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { changeSlide, changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { fittedFrame } from "../../model/fit-to-place.ts";
import { insertPicture, PICTURE_NAME } from "../../model/insert-picture.ts";
import { findObject, selectedPictures, selectObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { pictureArgument, pictureArguments } from "../../model/picture-file.ts";
import { pictureInPlace, takesPicture } from "../../model/picture-in-place.ts";
import type { PixelSize } from "../../model/picture-size.ts";
import { type Place, placeOnSlide } from "../../model/place-on-slide.ts";
import { plainPicture, uncropped, withImage } from "../../model/plain-picture.ts";
import { naturalSize, type ReadyPicture, readyPicture } from "../../model/ready-picture.ts";
import { withSlideRoot } from "../../model/remove-objects.ts";
import { type ResizedPlace, resizeObjects } from "../../model/resize-objects.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { onSlide } from "../../model/slide-command.ts";
import { storedImage } from "../../model/stored-image.ts";
import { view } from "../../model/view.ts";
import { replaceElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** The kinds of picture that a slide shows, by the extensions that tell them. */
const PICTURES = [".png", ".jpeg", ".gif", ".bmp", ".webp", ".svg"];

/** The files that the file picker offers. */
const PICTURE_FILES = [...PICTURES, ".jpg"];

/** The empty placeholder of the current slide that a picture is to go in. Throws when none that takes one has the name. */
function placeNamed(name: string): DrawnObject {
	const object = findObject(name);
	if (object === undefined || !takesPicture(object)) {
		throw new Error(t("problem.picture-placeholder", { name }));
	}
	return object;
}

/** Puts a picture in an empty placeholder of the current slide, whose place it takes. Gives its name. */
function fillPlace(place: DrawnObject, picture: ReadyPicture): string | undefined {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return undefined;
	const added = addReadyPicture(pack, slide.path, picture);
	const name = `${PICTURE_NAME} ${freeNumber(slide.objects)}`;
	const element = pictureInPlace(place, { name, blip: added.blip, size: picture.size });
	const root = replaceElement(readPart(added.pack, slide.path), place.source, element);
	changeSlide(withPart(added.pack, slide.path, root), { names: new Set([name]), text: null });
	return name;
}

/** Puts pictures on the current slide, each in front of the last, and selects them. The first goes in the placeholder named, if any. */
function insertAll(pictures: readonly ReadyPicture[], placeholder: string | undefined): void {
	const place = placeholder === undefined ? undefined : placeNamed(placeholder);
	const names = pictures.map((picture, index) =>
		place !== undefined && index === 0 ? fillPlace(place, picture) : insertPicture(picture),
	);
	selectObjects(names.filter((name) => name !== undefined));
}

async function insert(args: Arguments): Promise<void> {
	const placeholder = optionalText(args, "placeholder");
	const pictures: ReadyPicture[] = [];
	// One after another, as large ones take much memory while they are read.
	for (const picture of pictureArguments(args, "problem.picture", PICTURES)) {
		pictures.push(await readyPicture(picture));
	}
	batch(() => insertAll(pictures, placeholder));
}

/** Shows another image in a picture of the current slide, and leaves out the last one unless something else shows it. */
function showImage({ source }: DrawnObject, picture: ReadyPicture): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const added = addReadyPicture(pack, slide.path, picture);
	const root = readPart(added.pack, slide.path);
	const changed = replaceElement(root, source, withImage(source, added.blip));
	changeSlides(withSlideRoot(added.pack, slide.path, changed));
}

/** Gives the selected pictures the places that `placeOf` tells by their names. Those it tells none for stay. */
function placePictures(placeOf: (picture: DrawnObject) => Place | undefined): void {
	const places = new Map<DrawnObject, ResizedPlace>();
	for (const picture of selectedPictures()) {
		const place = placeOf(picture);
		if (place !== undefined) places.set(picture, { ...place, flipsH: false, flipsV: false });
	}
	resizeObjects(places);
}

async function change(args: Arguments): Promise<void> {
	const picture = await readyPicture(pictureArgument(args, "problem.picture", PICTURES));
	const [object, ...others] = selectedPictures();
	// The selection may have changed while the file was read.
	if (object === undefined || others.length > 0) return;
	const place = placeOnSlide(object);
	batch(() => {
		showImage(object, picture);
		placePictures(() => ({ ...place, ...fittedFrame(picture.size, place) }));
	});
}

function reset(): void {
	changeObjects(
		selectedPictures().map((object) => ({ object })),
		plainPicture,
	);
}

/** The size that a picture has at the resolution of its image, or undefined for one that Slides does not read. */
function ownSize({ image: path }: DrawnObject): PixelSize | undefined {
	const image = path === null ? undefined : storedImage(path);
	return image && naturalSize(image.bytes, image.type.extension);
}

/** Resets the selected pictures and gives each its whole image, upright and at its own size, with its top-left corner where it was. */
function resetSize(): void {
	const places = new Map(selectedPictures().map((each) => [each.name, placeOnSlide(each)]));
	batch(() => {
		changeObjects(
			selectedPictures().map((object) => ({ object })),
			(source) => uncropped(plainPicture(source)),
		);
		changeTransforms(selectedPictures(), () => (transform) => {
			const { rot: _, flipH: _h, flipV: _v, ...attributes } = transform.attributes;
			return { ...transform, attributes };
		});
		placePictures((picture) => {
			const [place, size] = [places.get(picture.name), ownSize(picture)];
			return place && size && { ...place, ...size };
		});
	});
}

/** A command that acts on the selected pictures, and so is disabled while none is. */
function onPictures(run: Command["run"]): Command {
	return { run, disabled: () => selectedPictures().length === 0 };
}

export const commands: Commands = {
	// Again, a picture goes in no placeholder, as the first one filled it.
	"insert.pictures": { ...onSlide(insert), repeats: ({ files }) => ({ files }) },
	"picture.change": { run: change, disabled: () => selectedPictures().length !== 1 },
	"picture.reset": onPictures(reset),
	"picture.reset-size": onPictures(resetSize),
};

/** What asking for pictures works with. */
interface Host {
	readonly openware: Openware;
	readonly session: Session;
}

/** Asks for picture files. Gives none when the person chooses none. */
async function choosePictures(
	{ openware }: Host,
	multiple: boolean,
): Promise<{ name: string; bytes: Uint8Array }[]> {
	const files = await openware.files.open({ accept: PICTURE_FILES, multiple }).catch(() => []);
	return files.map(({ name, data }) => ({ name, bytes: new Uint8Array(data) }));
}

/** Asks for pictures and puts them on the current slide, as Insert > Pictures does. */
export async function requestPictures(host: Host): Promise<void> {
	const files = await choosePictures(host, true);
	if (files.length > 0) runCommand(host.session, "insert.pictures", { files });
}

/** Asks for one picture and puts it in an empty placeholder, as its Pictures icon does. */
export async function requestPictureFor(host: Host, placeholder: string): Promise<void> {
	const files = await choosePictures(host, false);
	if (files.length > 0) runCommand(host.session, "insert.pictures", { files, placeholder });
}

/** Asks for one picture and shows it in place of the selected one, as Change Picture does. */
export async function requestChange(host: Host): Promise<void> {
	const files = await choosePictures(host, false);
	if (files.length > 0) runCommand(host.session, "picture.change", { files });
}

/** Puts pictures that another app offers on the current slide, in a view that shows it. Gives whether the offer is one of pictures. */
export function takeOfferedPictures(host: Host, { name }: FileOffer): boolean {
	const isPicture = PICTURE_FILES.some((extension) => name.toLowerCase().endsWith(extension));
	if (!isPicture) return false;
	if (!["normal", "outline"].includes(view())) runCommand(host.session, "view.normal");
	void requestPictures(host);
	return true;
}
