// Finds a C++ class of libshell.so by its name, without knowing any address in the library.
#pragma once

#include <stdint.h>

namespace sq_shell {

struct ShellClass {
  /** The table of its virtual functions; null when the class wasn't found. */
  void **functions = nullptr;
  /** Makes an object (allocates it too), when the class has a function for just that. */
  void *(*create)() = nullptr;
};

/** [name] as the compiler writes it in the type information, e.g. "25ControllerRenderingSystem". */
ShellClass find_class(const char *name);

/** True when [code] mentions all the numbers ("mov w, #n") within its first [length] instructions. */
bool uses_numbers(const void *code, int length, const uint32_t *numbers, int count);

/** True when one of the first [length] instructions of [code] is [instruction], compared under [mask]. */
bool has_instruction(const void *code, int length, uint32_t instruction, uint32_t mask);

/** The target of a function that is only a jump to another one; the function itself otherwise. */
void *skip_jump(void *function);

/** Puts [replacement] in a table of virtual functions; returns the old function, null on failure. */
void *replace_function(void **entry, void *replacement);

}  // namespace sq_shell
