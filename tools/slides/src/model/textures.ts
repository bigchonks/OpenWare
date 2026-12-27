import { hexOf, rgbOf } from "./colour-maths.ts";
import { pngFile } from "./png-file.ts";
import {
	blend,
	clouds,
	drops,
	flowers,
	fossil,
	grain,
	patches,
	type Shade,
	specks,
	TEXTURE_SIDE,
	twill,
	veins,
	weave,
	woodGrain,
} from "./texture-shades.ts";

/** A texture: its colours as #RRGGBB, and how it goes from the dark one to the light one. */
interface Texture {
	readonly dark: string;
	readonly light: string;
	readonly shade: Shade;
}

/** A sheet of paper: soft clouds, with grains as strong as given. */
function paper(seed: number, grains: number): Shade {
	return blend([1 - grains, clouds(seed)], [grains, grain(seed + 7)]);
}

/** The textures of Shape Fill, by the names that commands take, in the order the gallery shows them. */
const TEXTURES = {
	Papyrus: {
		dark: "#C9AE74",
		light: "#F0E2B8",
		shade: blend([0.45, patches(1, 4, 64)], [0.35, patches(2, 64, 4)], [0.2, clouds(3)]),
	},
	Canvas: { dark: "#B8AA8C", light: "#F1E9D6", shade: blend([0.8, weave(4)], [0.2, grain(4)]) },
	Denim: { dark: "#1F3A5F", light: "#6F93BC", shade: blend([0.7, twill(8)], [0.3, grain(5)]) },
	"Woven Mat": {
		dark: "#7A5A2B",
		light: "#DDBE82",
		shade: blend([0.85, weave(16)], [0.15, patches(6, 64, 64)]),
	},
	"Water Droplets": { dark: "#5E8FA8", light: "#F2FAFD", shade: drops(7) },
	"Paper Bag": { dark: "#B08A58", light: "#D3B184", shade: paper(8, 0.35) },
	"Fish Fossil": { dark: "#7D6A4A", light: "#E3D5B4", shade: fossil(9) },
	Sand: { dark: "#C4A878", light: "#F3E3C0", shade: paper(10, 0.7) },
	"Green Marble": { dark: "#0F3B2C", light: "#5F9C80", shade: veins(11, 2) },
	"White Marble": { dark: "#B9BDC4", light: "#FAFAFB", shade: veins(12, 2) },
	"Brown Marble": { dark: "#5A3A28", light: "#C89F7C", shade: veins(13, 2) },
	Granite: {
		dark: "#4A4A4E",
		light: "#D6D4D2",
		shade: blend([0.45, patches(14, 64, 64)], [0.35, patches(15, 32, 32)], [0.2, grain(16)]),
	},
	Newsprint: { dark: "#CFCBC0", light: "#EFECE3", shade: paper(17, 0.5) },
	"Recycled Paper": {
		dark: "#A79F8E",
		light: "#EDE8DC",
		shade: blend([0.7, paper(18, 0.3)], [0.3, specks(19, 32, 0.15)]),
	},
	Parchment: { dark: "#E3D3A2", light: "#FBF3D9", shade: paper(20, 0.1) },
	Stationery: {
		dark: "#D9DDE6",
		light: "#FBFCFE",
		shade: blend([0.6, patches(21, 64, 4)], [0.4, grain(22)]),
	},
	"Blue Tissue Paper": { dark: "#9FC3E6", light: "#E4F0FB", shade: clouds(23, 8) },
	"Pink Tissue Paper": { dark: "#EBAFC4", light: "#FCE8EF", shade: clouds(24, 8) },
	"Purple Mesh": { dark: "#4B2E78", light: "#B79CE0", shade: weave(8) },
	Bouquet: { dark: "#8E5AA8", light: "#F7ECFA", shade: flowers(25) },
	Cork: {
		dark: "#7E522B",
		light: "#DDAE77",
		shade: blend([0.5, patches(26, 32, 32)], [0.3, grain(27)], [0.2, specks(28, 32, 0.25)]),
	},
	Walnut: { dark: "#3B2416", light: "#83583A", shade: woodGrain(29, 4) },
	Oak: { dark: "#B98B50", light: "#E8C893", shade: woodGrain(30, 6) },
	"Medium Wood": { dark: "#8A5327", light: "#C98F56", shade: woodGrain(31, 5) },
} as const satisfies Readonly<Record<string, Texture>>;

export type TextureName = keyof typeof TEXTURES;

export const TEXTURE_NAMES = Object.keys(TEXTURES) as readonly TextureName[];

/** How many colours a texture's file has, from its dark one to its light one. */
const TONES = 64;

/** The colours from one to another, three bytes each. */
function palette({ dark, light }: Texture): Uint8Array {
	const [from, to] = [rgbOf(dark), rgbOf(light)];
	const bytes = Array.from({ length: TONES }, (_, tone) => {
		const share = tone / (TONES - 1);
		const mix = (part: 0 | 1 | 2) => from[part] + (to[part] - from[part]) * share;
		const hex = hexOf([mix(0), mix(1), mix(2)]);
		return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
	});
	return Uint8Array.from(bytes.flat());
}

function drawTexture(texture: Texture): Uint8Array {
	const pixels = new Uint8Array(TEXTURE_SIDE ** 2);
	for (const index of pixels.keys()) {
		const shade = texture.shade(index % TEXTURE_SIDE, Math.floor(index / TEXTURE_SIDE));
		pixels[index] = Math.round(Math.min(1, Math.max(0, shade)) * (TONES - 1));
	}
	const size = { width: TEXTURE_SIDE, height: TEXTURE_SIDE };
	return pngFile({ ...size, colours: "palette", palette: palette(texture), pixels });
}

/** The files of the textures drawn so far. */
const drawn = new Map<TextureName, Uint8Array>();

/** The PNG file of a texture, which repeats without a seam. */
export function textureFile(name: TextureName): Uint8Array {
	const bytes = drawn.get(name) ?? drawTexture(TEXTURES[name]);
	drawn.set(name, bytes);
	return bytes;
}
