/* Windows only. The functions of Microsoft's loader library, under the names the engine's bindings
 * ask for. The first call loads the library that src/loader.rs put beside the program. The linker's
 * own way of loading a library late writes to a table that newer linkers make read-only, which ends
 * the program. */

#include <windows.h>

#define NAME L"WebView2Loader.dll"
#define LONGEST 32768

static HMODULE library(void) {
	static HMODULE loaded;
	static WCHAR path[LONGEST];
	if (loaded != NULL) return loaded;
	DWORD length = GetModuleFileNameW(NULL, path, LONGEST);
	if (length == 0 || length >= LONGEST) return NULL;
	while (length > 0 && path[length - 1] != L'\\') length--;
	if (length + sizeof(NAME) / sizeof(WCHAR) > LONGEST) return NULL;
	lstrcpyW(path + length, NAME);
	loaded = LoadLibraryExW(path, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
	return loaded;
}

static HRESULT missing(void) {
	DWORD code = GetLastError();
	return HRESULT_FROM_WIN32(code != 0 ? code : ERROR_MOD_NOT_FOUND);
}

/* The program's code reaches a library's function through a pointer named __imp_<function>. */
#define FORWARD(name, parameters, arguments)                                                       \
	HRESULT STDAPICALLTYPE name parameters {                                                       \
		typedef HRESULT(STDAPICALLTYPE * Function) parameters;                                     \
		HMODULE from = library();                                                                  \
		Function function = from ? (Function)(void *)GetProcAddress(from, #name) : NULL;           \
		return function ? function arguments : missing();                                          \
	}                                                                                              \
	void *__imp_##name = (void *)name;

FORWARD(CompareBrowserVersions, (LPCWSTR one, LPCWSTR other, int *result), (one, other, result))
FORWARD(CreateCoreWebView2Environment, (void *created), (created))
FORWARD(
	CreateCoreWebView2EnvironmentWithOptions,
	(LPCWSTR engine, LPCWSTR data, void *options, void *created),
	(engine, data, options, created))
FORWARD(
	GetAvailableCoreWebView2BrowserVersionString, (LPCWSTR engine, LPWSTR *version), (engine, version))
FORWARD(
	GetAvailableCoreWebView2BrowserVersionStringWithOptions,
	(LPCWSTR engine, void *options, LPWSTR *version),
	(engine, options, version))
