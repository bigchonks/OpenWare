import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { downloadCloudFile, type StoredFile } from "../../services/cloud.ts";
import { FileIcon } from "../icons.tsx";

const PICTURES = new Set([
	"image/avif",
	"image/bmp",
	"image/gif",
	"image/jpeg",
	"image/png",
	"image/svg+xml",
	"image/webp",
]);
/** A small picture is the whole file made small, so large files keep the plain icon. */
const LARGEST = 3 * 1024 * 1024;
const AT_ONCE = 4;
const KEPT = 200;

export const isPicture = (file: StoredFile): boolean => PICTURES.has(file.type);

/** The pictures read so far, by file and when it changed, oldest first. */
const read = new Map<string, Promise<string>>();
const waiting: (() => void)[] = [];
let running = 0;

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
	if (running >= AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
	running += 1;
	try {
		return await work();
	} finally {
		running -= 1;
		waiting.shift()?.();
	}
}

function pictureOf(file: StoredFile): Promise<string> {
	const key = `${file.id} ${file.modifiedAt}`;
	const known = read.get(key);
	if (known !== undefined) return known;
	const address = inTurn(async () => {
		const { data } = await downloadCloudFile(file.id);
		return URL.createObjectURL(new Blob([data], { type: file.type }));
	});
	read.set(key, address);
	address.catch(() => read.delete(key));
	const [oldest] = read;
	if (read.size > KEPT && oldest !== undefined) {
		read.delete(oldest[0]);
		oldest[1].then(URL.revokeObjectURL, () => {});
	}
	return address;
}

/** What a file is at a glance: the picture itself once it is in view, or an icon. */
export function Thumb(props: { file: StoredFile }) {
	const [address, setAddress] = createSignal<string>();
	let place: HTMLSpanElement | undefined;
	onMount(() => {
		if (!isPicture(props.file) || props.file.size > LARGEST || place === undefined) return;
		if (typeof IntersectionObserver === "undefined") return;
		const seen = new IntersectionObserver((entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return;
			seen.disconnect();
			pictureOf(props.file).then(setAddress, () => {});
		});
		seen.observe(place);
		onCleanup(() => seen.disconnect());
	});
	return (
		<span ref={place} class="thumb">
			<Show when={address()} fallback={<FileIcon size={18} class="thumb__icon" />}>
				{(source) => <img src={source()} alt="" onError={() => setAddress(undefined)} />}
			</Show>
		</span>
	);
}
