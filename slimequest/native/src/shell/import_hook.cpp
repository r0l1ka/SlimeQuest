#include "import_hook.h"

#include <elf.h>
#include <link.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

#include "log.h"

namespace sq_shell {
namespace {

struct Request {
  const char *library;
  ImportHook *hooks;
  int count;
  bool linked;
};

bool ends_with(const char *s, const char *end) {
  size_t a = strlen(s), b = strlen(end);
  return a >= b && strcmp(s + a - b, end) == 0;
}

int visit(dl_phdr_info *info, size_t, void *data) {
  auto *r = static_cast<Request *>(data);
  if (info->dlpi_name == nullptr || !ends_with(info->dlpi_name, r->library)) return 0;
  const ElfW(Dyn) *dynamic = nullptr;
  for (int i = 0; i < info->dlpi_phnum; i++)
    if (info->dlpi_phdr[i].p_type == PT_DYNAMIC)
      dynamic = reinterpret_cast<const ElfW(Dyn) *>(info->dlpi_addr + info->dlpi_phdr[i].p_vaddr);
  if (dynamic == nullptr) return 1;

  const ElfW(Sym) *symbols = nullptr;
  const char *strings = nullptr;
  const ElfW(Rela) *jumps = nullptr;
  size_t jump_bytes = 0;
  for (const ElfW(Dyn) *d = dynamic; d->d_tag != DT_NULL; d++) {
    if (d->d_tag == DT_SYMTAB) symbols = reinterpret_cast<const ElfW(Sym) *>(info->dlpi_addr + d->d_un.d_ptr);
    if (d->d_tag == DT_STRTAB) strings = reinterpret_cast<const char *>(info->dlpi_addr + d->d_un.d_ptr);
    if (d->d_tag == DT_JMPREL) jumps = reinterpret_cast<const ElfW(Rela) *>(info->dlpi_addr + d->d_un.d_ptr);
    if (d->d_tag == DT_PLTRELSZ) jump_bytes = d->d_un.d_val;
  }
  if (symbols == nullptr || strings == nullptr || jumps == nullptr) return 1;

  const size_t page = static_cast<size_t>(sysconf(_SC_PAGESIZE));
  for (size_t i = 0; i < jump_bytes / sizeof(ElfW(Rela)); i++) {
    const char *name = strings + symbols[ELF64_R_SYM(jumps[i].r_info)].st_name;
    for (int h = 0; h < r->count; h++) {
      ImportHook &hook = r->hooks[h];
      if (hook.done || strcmp(name, hook.symbol) != 0) continue;
      auto *slot = reinterpret_cast<void **>(info->dlpi_addr + jumps[i].r_offset);
      void *now = __atomic_load_n(slot, __ATOMIC_ACQUIRE);
      // Not linked yet: the table still has a small number from the file, not an address.
      if (reinterpret_cast<uintptr_t>(now) < (1ull << 32)) return 1;
      auto start = reinterpret_cast<uintptr_t>(slot) & ~(page - 1);
      // Stays writable: the linker may still be working on this page.
      if (mprotect(reinterpret_cast<void *>(start), page, PROT_READ | PROT_WRITE) != 0) {
        LOGE("can't change the import %s", name);
        continue;
      }
      *hook.original = now;
      __atomic_store_n(slot, hook.replacement, __ATOMIC_RELEASE);
      hook.done = true;
    }
  }
  r->linked = true;
  return 1;
}

}  // namespace

bool hook_imports(const char *library, ImportHook *hooks, int count) {
  Request r{library, hooks, count, false};
  dl_iterate_phdr(visit, &r);
  return r.linked;
}

}  // namespace sq_shell
