// The part of the C library that would reach a system, for a tool's C crates in a browser page,
// where there is none. scripts/native-web.sh links it before wasi-libc, which gives the rest: memory,
// strings and mathematics. What a crate says goes nowhere, and what it cannot go on after stops the
// program, as a panic does.
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

FILE *const stdout = 0;
FILE *const stderr = 0;

int fprintf(FILE *file, const char *format, ...) { return 0; }
int vfprintf(FILE *file, const char *format, va_list values) { return 0; }
int printf(const char *format, ...) { return 0; }
int puts(const char *text) { return 0; }
int fputs(const char *text, FILE *file) { return 0; }
int fputc(int character, FILE *file) { return character; }
int putchar(int character) { return character; }
int fflush(FILE *file) { return 0; }
char *getenv(const char *name) { return 0; }
void abort(void) { __builtin_trap(); }
void exit(int code) { __builtin_trap(); }
void __assert_fail(const char *text, const char *file, int line, const char *function) {
	__builtin_trap();
}

// What clang's stack protector compares and calls. wasi-libc fills the guard with random bytes of the
// system; a fixed one finds a function that writes past its own data as well.
uintptr_t __stack_chk_guard = 0x5bd1e995;
void __stack_chk_fail(void) { __builtin_trap(); }
