export interface FontFiles {
	readonly regular: URL;
	readonly italic?: URL;
	readonly bold?: URL;
	readonly boldItalic?: URL;
}

// Vite finds a file by the literal in its `new URL`, so each one is written out.
export const FONT_FILES = {
	Inter: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/inter/400Regular_Italic/Inter_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/inter/700Bold_Italic/Inter_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	Lato: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/lato/400Regular/Lato_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/lato/400Regular_Italic/Lato_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/lato/700Bold/Lato_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/lato/700Bold_Italic/Lato_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	Merriweather: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/merriweather/400Regular/Merriweather_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/merriweather/400Regular_Italic/Merriweather_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/merriweather/700Bold/Merriweather_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/merriweather/700Bold_Italic/Merriweather_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	Montserrat: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/montserrat/400Regular/Montserrat_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/montserrat/400Regular_Italic/Montserrat_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/montserrat/700Bold/Montserrat_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/montserrat/700Bold_Italic/Montserrat_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Noto Sans": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/noto-sans/400Regular_Italic/NotoSans_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/noto-sans/700Bold_Italic/NotoSans_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Noto Serif": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/noto-serif/400Regular/NotoSerif_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/noto-serif/400Regular_Italic/NotoSerif_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/noto-serif/700Bold/NotoSerif_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/noto-serif/700Bold_Italic/NotoSerif_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Open Sans": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/open-sans/400Regular/OpenSans_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/open-sans/400Regular_Italic/OpenSans_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/open-sans/700Bold/OpenSans_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/open-sans/700Bold_Italic/OpenSans_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Playfair Display": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/playfair-display/400Regular/PlayfairDisplay_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/playfair-display/400Regular_Italic/PlayfairDisplay_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/playfair-display/700Bold/PlayfairDisplay_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/playfair-display/700Bold_Italic/PlayfairDisplay_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	Roboto: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/roboto/400Regular_Italic/Roboto_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/roboto/700Bold/Roboto_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/roboto/700Bold_Italic/Roboto_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Roboto Mono": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/roboto-mono/400Regular/RobotoMono_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/roboto-mono/400Regular_Italic/RobotoMono_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/roboto-mono/700Bold/RobotoMono_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/roboto-mono/700Bold_Italic/RobotoMono_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Source Sans 3": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/source-sans-3/400Regular/SourceSans3_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/source-sans-3/400Regular_Italic/SourceSans3_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/source-sans-3/700Bold/SourceSans3_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/source-sans-3/700Bold_Italic/SourceSans3_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Source Serif 4": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/source-serif-4/400Regular/SourceSerif4_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/source-serif-4/400Regular_Italic/SourceSerif4_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/source-serif-4/700Bold/SourceSerif4_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/source-serif-4/700Bold_Italic/SourceSerif4_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	Carlito: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/carlito/400Regular/Carlito_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/carlito/400Regular_Italic/Carlito_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/carlito/700Bold/Carlito_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/carlito/700Bold_Italic/Carlito_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	Caladea: {
		regular: new URL(
			"../node_modules/@expo-google-fonts/caladea/400Regular/Caladea_400Regular.ttf",
			import.meta.url,
		),
		italic: new URL(
			"../node_modules/@expo-google-fonts/caladea/400Regular_Italic/Caladea_400Regular_Italic.ttf",
			import.meta.url,
		),
		bold: new URL(
			"../node_modules/@expo-google-fonts/caladea/700Bold/Caladea_700Bold.ttf",
			import.meta.url,
		),
		boldItalic: new URL(
			"../node_modules/@expo-google-fonts/caladea/700Bold_Italic/Caladea_700Bold_Italic.ttf",
			import.meta.url,
		),
	},
	"Liberation Sans": {
		regular: new URL("../fonts/liberation/LiberationSans-Regular.ttf", import.meta.url),
		italic: new URL("../fonts/liberation/LiberationSans-Italic.ttf", import.meta.url),
		bold: new URL("../fonts/liberation/LiberationSans-Bold.ttf", import.meta.url),
		boldItalic: new URL("../fonts/liberation/LiberationSans-BoldItalic.ttf", import.meta.url),
	},
	"Liberation Serif": {
		regular: new URL("../fonts/liberation/LiberationSerif-Regular.ttf", import.meta.url),
		italic: new URL("../fonts/liberation/LiberationSerif-Italic.ttf", import.meta.url),
		bold: new URL("../fonts/liberation/LiberationSerif-Bold.ttf", import.meta.url),
		boldItalic: new URL("../fonts/liberation/LiberationSerif-BoldItalic.ttf", import.meta.url),
	},
	"Liberation Mono": {
		regular: new URL("../fonts/liberation/LiberationMono-Regular.ttf", import.meta.url),
		italic: new URL("../fonts/liberation/LiberationMono-Italic.ttf", import.meta.url),
		bold: new URL("../fonts/liberation/LiberationMono-Bold.ttf", import.meta.url),
		boldItalic: new URL("../fonts/liberation/LiberationMono-BoldItalic.ttf", import.meta.url),
	},
	"STIX Two Math": {
		regular: new URL(
			"../node_modules/@expo-google-fonts/stix-two-math/400Regular/STIXTwoMath_400Regular.ttf",
			import.meta.url,
		),
	},
} as const satisfies Record<string, FontFiles>;
