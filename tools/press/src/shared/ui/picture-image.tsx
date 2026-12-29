import { createPictureUrl, type LookedPicture } from "../../model/adjusted-url.ts";

/** The image of a picture in its look. */
export function PictureImage(props: { picture: LookedPicture }) {
	const url = createPictureUrl(() => props.picture);
	return <img alt="" draggable={false} src={url()} />;
}
