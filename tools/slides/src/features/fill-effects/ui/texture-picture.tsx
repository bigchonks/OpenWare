import { type TextureName, textureFile } from "../../../model/textures.ts";
import "./texture-picture.css";

/** The addresses that show the textures, made once each. */
const urls = new Map<TextureName, string>();

function textureUrl(name: TextureName): string {
	const known = urls.get(name);
	if (known !== undefined) return known;
	const url = URL.createObjectURL(new Blob([textureFile(name).slice()], { type: "image/png" }));
	urls.set(name, url);
	return url;
}

/** A piece of a texture. */
export function TexturePicture(props: { name: TextureName }) {
	return <img class="texture-picture" src={textureUrl(props.name)} alt="" />;
}
