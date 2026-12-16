#include "shell_class.h"

#include <elf.h>
#include <link.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

#include <vector>

#include "log.h"

namespace sq_shell {
namespace {

struct Range {
  uintptr_t start, end;
};

struct Segments {
  std::vector<Range> fixed, data;  // code and names (in one segment in v2.7), tables
};

int visit(dl_phdr_info *info, size_t, void *to) {
  const char *name = info->dlpi_name != nullptr ? strrchr(info->dlpi_name, '/') : nullptr;
  if (name == nullptr || strcmp(name, "/libshell.so") != 0) return 0;
  auto *s = static_cast<Segments *>(to);
  for (int i = 0; i < info->dlpi_phnum; i++) {
    const auto &p = info->dlpi_phdr[i];
    if (p.p_type != PT_LOAD) continue;
    const uintptr_t start = info->dlpi_addr + p.p_vaddr;
    // Only what comes from the file: names, tables and code are never in the zeroed part.
    ((p.p_flags & PF_W) != 0 ? s->data : s->fixed).push_back({start, start + p.p_filesz});
  }
  return 1;
}

/** All places in [ranges] that hold the address [value]. */
std::vector<uintptr_t> holders(const std::vector<Range> &ranges, uintptr_t value) {
  std::vector<uintptr_t> found;
  for (const Range &r : ranges)
    for (uintptr_t a = (r.start + 7) & ~uintptr_t{7}; a + 8 <= r.end; a += 8)
      if (*reinterpret_cast<const uintptr_t *>(a) == value) found.push_back(a);
  return found;
}

/** The address an "adrp + add" pair at [code] makes; 0 when it isn't one. */
uintptr_t address_made(const uint32_t *code) {
  const uint32_t adrp = code[0], add = code[1];
  if ((adrp & 0x9F000000) != 0x90000000 || (add & 0xFFC00000) != 0x91000000) return 0;
  if (((add >> 5) & 31) != (adrp & 31)) return 0;
  int64_t pages = static_cast<int64_t>(((adrp >> 5) & 0x7FFFF) << 2 | ((adrp >> 29) & 3));
  if (pages & (1 << 20)) pages -= 1 << 21;
  return (reinterpret_cast<uintptr_t>(code) & ~uintptr_t{0xFFF}) + static_cast<uintptr_t>(pages * 4096) +
         ((add >> 10) & 0xFFF);
}

}  // namespace

bool uses_numbers(const void *code, int length, const uint32_t *numbers, int count) {
  auto *c = static_cast<const uint32_t *>(code);
  for (int n = 0; n < count; n++) {
    bool used = false;
    for (int i = 0; i < length && !used; i++)
      used = (c[i] & 0xFFE00000) == 0x52800000 && ((c[i] >> 5) & 0xFFFF) == numbers[n];
    if (!used) return false;
  }
  return true;
}

bool has_instruction(const void *code, int length, uint32_t instruction, uint32_t mask) {
  auto *c = static_cast<const uint32_t *>(code);
  for (int i = 0; i < length; i++)
    if ((c[i] & mask) == instruction) return true;
  return false;
}

void *skip_jump(void *function) {
  const uint32_t op = *static_cast<const uint32_t *>(function);
  if ((op & 0xFC000000) != 0x14000000) return function;
  int64_t words = op & 0x3FFFFFF;
  if (words & (1 << 25)) words -= 1 << 26;
  return static_cast<char *>(function) + words * 4;
}

ShellClass find_class(const char *name) {
  ShellClass found;
  Segments s;
  dl_iterate_phdr(visit, &s);
  // The name, with the zeros around it: "ControllerRenderingSystem" is also the end of other names.
  const size_t length = strlen(name) + 2;
  std::vector<char> wanted(length, 0);
  memcpy(wanted.data() + 1, name, length - 2);
  uintptr_t text = 0;
  for (const Range &r : s.fixed)
    if (const void *at = memmem(reinterpret_cast<const void *>(r.start), r.end - r.start, wanted.data(), length))
      text = reinterpret_cast<uintptr_t>(at) + 1;
  if (text == 0) return found;
  // Type information is {its own class, name, ...}; before the first function of a table stand {0, type}.
  for (uintptr_t named : holders(s.data, text))
    for (uintptr_t typed : holders(s.data, named - 8))
      if (*reinterpret_cast<const uintptr_t *>(typed - 8) == 0)
        found.functions = reinterpret_cast<void **>(typed + 8);
  if (found.functions == nullptr) return found;

  // The only code that uses the table is what makes an object of the class.
  std::vector<const uint32_t *> makers;
  for (const Range &r : s.fixed)
    for (auto *c = reinterpret_cast<const uint32_t *>(r.start); c + 2 <= reinterpret_cast<const uint32_t *>(r.end); c++)
      if (address_made(c) == reinterpret_cast<uintptr_t>(found.functions)) makers.push_back(c);
  if (makers.size() != 1) return found;
  const uint32_t *c = makers[0];
  for (int back = 0; back < 64; back++, c--) {
    if ((*c & 0xFFC07FFF) != 0xA9807BFD) continue;  // stp x29, x30, [sp, #-n]!
    found.create = reinterpret_cast<void *(*)()>(const_cast<uint32_t *>(c));
    break;
  }
  return found;
}

void *replace_function(void **entry, void *replacement) {
  const size_t page = static_cast<size_t>(sysconf(_SC_PAGESIZE));
  void *start = reinterpret_cast<void *>(reinterpret_cast<uintptr_t>(entry) & ~(page - 1));
  if (mprotect(start, page, PROT_READ | PROT_WRITE) != 0) return nullptr;
  void *old = *entry;
  __atomic_store_n(entry, replacement, __ATOMIC_RELEASE);
  return old;
}

}  // namespace sq_shell
