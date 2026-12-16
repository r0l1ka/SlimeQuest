// Redirects functions a loaded library imports, by name: the library's import table gets the address of
// our function instead. Other libraries in the process keep calling the original. Needs no addresses
// inside the library, so it doesn't depend on its version.
#pragma once

namespace sq_shell {

struct ImportHook {
  const char *symbol;
  void *replacement;
  /** Gets the original function; call it from the replacement. */
  void **original;
  bool done;
};

/**
 * Looks for a loaded library whose path ends with [library] and redirects the [hooks] that are not done.
 * Returns false when the library isn't loaded and linked yet (call again).
 */
bool hook_imports(const char *library, ImportHook *hooks, int count);

}  // namespace sq_shell
