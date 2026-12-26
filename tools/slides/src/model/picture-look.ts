import { withBevel, withCamera } from "./depth.ts";
import { propertiesOf } from "./read-transform.ts";
import { element, type XmlElement } from "./xml.ts";

/** What makes a look: elements that a p:spPr may hold, and its bevel and camera if it has them. */
interface LookParts {
	/** In the order that Office Open XML wants. */
	readonly elements: readonly XmlElement[];
	readonly bevel?: XmlElement | undefined;
	readonly camera?: XmlElement | undefined;
}

/** A p:spPr that holds how a picture looks, to be given to pictures. */
export function pictureLook({ elements, bevel, camera }: LookParts): XmlElement {
	const plain = element("p:pic", {}, [element("p:spPr", {}, elements)]);
	const bevelled = bevel === undefined ? plain : withBevel(plain, bevel);
	const seen = camera === undefined ? bevelled : withCamera(bevelled, camera);
	return propertiesOf(seen) ?? element("p:spPr");
}
