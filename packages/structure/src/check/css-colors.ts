const NAMED = `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue
blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan
darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen
darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey
darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite
forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink
indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral
lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen
lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue
mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin
navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white
whitesmoke yellow yellowgreen`;

const SYSTEM = `accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas canvastext
field fieldtext graytext highlight highlighttext linktext mark marktext selecteditem
selecteditemtext visitedtext`;

/** Named, system and special colour keywords, in lower case. */
export const COLOR_NAMES: ReadonlySet<string> = new Set([
	...`${NAMED} ${SYSTEM}`.split(/\s+/),
	"transparent",
	"currentcolor",
]);

/** Functions that build a colour from literal channels. `color-mix()` is not one: it mixes colours. */
export const COLOR_FUNCTIONS: ReadonlySet<string> = new Set([
	"rgb",
	"rgba",
	"hsl",
	"hsla",
	"hwb",
	"lab",
	"lch",
	"oklab",
	"oklch",
	"color",
	"device-cmyk",
]);

const HEX_COLOR = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

export function isHexColor(text: string): boolean {
	return HEX_COLOR.test(text);
}

const COLOR_PROPERTY =
	/color|^background|^border|^outline|shadow$|^fill$|^stroke$|^column-rule|^text-decoration|^text-emphasis|^text-stroke|^mask|filter$|^--/;
const VENDOR_PREFIX = /^-(?:webkit|moz|ms|o)-/;

/**
 * Properties whose value may hold a colour keyword. Elsewhere a word like `tan` can be a grid area
 * or an animation name, so keywords are only colours here. Hex values and colour functions are
 * colours in any property.
 */
export function takesColor(property: string): boolean {
	return COLOR_PROPERTY.test(property.replace(VENDOR_PREFIX, ""));
}
