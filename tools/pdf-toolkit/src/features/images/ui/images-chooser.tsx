import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FileChooser } from "../../../shared/ui/file-chooser.tsx";
import { setImagesChooser } from "../state.ts";

/** The hidden file input that Add images opens; it takes PNG and JPEG images. */
export function ImagesChooser(props: { session: HeadlessSession }) {
	return (
		<FileChooser
			ref={setImagesChooser}
			session={props.session}
			command="file.add-images"
			accept="image/png,image/jpeg,.png,.jpg,.jpeg"
			multiple
		/>
	);
}
