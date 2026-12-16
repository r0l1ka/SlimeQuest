// SlimeQuest's Zygisk library, part of the SlimeQuest Magisk module (zygisk/arm64-v8a.so).
//
// Zygisk loads it into every app process. It does nothing except in the Quest Home process,
// com.oculus.vrshell ("Shell", the OpenXR app that draws Home, the menus over apps and the controllers):
// there it loads shell/libsq_shell.so from the module folder, which does the real work (src/shell).
//
// It is this small on purpose: Magisk reads Zygisk libraries only when the headset starts, while
// libsq_shell.so is read again every time Home starts.
//
// Safety: if Home ends within its first seconds several times in a row with libsq_shell.so loaded, the
// library is not loaded any more until the module is updated (see shell/guard.h). The user never gets stuck without
// Home because of SlimeQuest.
#include <android/dlext.h>
#include <android/log.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#include "shell/guard.h"
#include "zygisk_min.hpp"

namespace {

constexpr const char *kTag = "SlimeQuest";
constexpr const char *kShell = "com.oculus.vrshell";
constexpr const char *kLibrary = "shell/libsq_shell.so";

#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, kTag, __VA_ARGS__)

class SlimeQuestModule : public zygisk::ModuleBase {
 public:
  void init(zygisk::api_table *api, JNIEnv *env) {
    api_ = api;
    env_ = env;
  }

  /** Still with zygote's rights: the module folder can be opened here, but not later by the app. */
  void preAppSpecialize(zygisk::AppSpecializeArgs *args) override {
    if (!is_shell(args)) {
      unload();
      return;
    }
    int dir = api_->getModuleDir != nullptr ? api_->getModuleDir(api_->impl) : -1;
    if (dir >= 0) {
      library_fd_ = openat(dir, kLibrary, O_RDONLY | O_CLOEXEC);
      close(dir);
    }
    if (library_fd_ < 0) {
      LOGE("Home: the module has no %s", kLibrary);
      unload();
      return;
    }
    if (api_->exemptFd == nullptr || !api_->exemptFd(library_fd_)) {
      LOGE("Home: can't keep %s open", kLibrary);
      close(library_fd_);
      library_fd_ = -1;
      unload();
    }
  }

  /** With Home's own rights. */
  void postAppSpecialize(const zygisk::AppSpecializeArgs *) override {
    if (library_fd_ < 0) return;
    struct stat st{};
    fstat(library_fd_, &st);
    if (!sq_guard::may_start(st.st_mtim.tv_sec)) {
      LOGE("Home: it ended early with SlimeQuest's part too often, so that part is off until the next update");
    } else {
      android_dlextinfo ext{};
      ext.flags = ANDROID_DLEXT_USE_LIBRARY_FD;
      ext.library_fd = library_fd_;
      void *handle = android_dlopen_ext("libsq_shell.so", RTLD_NOW | RTLD_LOCAL, &ext);
      auto start = handle != nullptr ? reinterpret_cast<void (*)()>(dlsym(handle, "sq_shell_start")) : nullptr;
      if (start == nullptr) LOGE("Home: can't load %s: %s", kLibrary, dlerror());
      else start();
    }
    close(library_fd_);
    library_fd_ = -1;
    unload();  // libsq_shell.so stays; this library is done
  }

 private:
  bool is_shell(zygisk::AppSpecializeArgs *args) {
    if (env_ == nullptr || args->nice_name == nullptr) return false;
    const char *name = env_->GetStringUTFChars(args->nice_name, nullptr);
    if (name == nullptr) return false;
    const bool same = strcmp(name, kShell) == 0;  // not its helpers, "com.oculus.vrshell:something"
    env_->ReleaseStringUTFChars(args->nice_name, name);
    return same;
  }

  void unload() {
    if (api_->setOption != nullptr) api_->setOption(api_->impl, zygisk::DLCLOSE_MODULE_LIBRARY);
  }

  zygisk::api_table *api_ = nullptr;
  JNIEnv *env_ = nullptr;
  int library_fd_ = -1;
};

SlimeQuestModule g_module;

}  // namespace

extern "C" [[gnu::visibility("default")]] void zygisk_module_entry(zygisk::api_table *table, JNIEnv *env) {
  using namespace zygisk;
  static module_abi abi{
      kApiVersion,
      &g_module,
      [](ModuleBase *m, AppSpecializeArgs *a) { m->preAppSpecialize(a); },
      [](ModuleBase *m, const AppSpecializeArgs *a) { m->postAppSpecialize(a); },
      [](ModuleBase *m, ServerSpecializeArgs *a) { m->preServerSpecialize(a); },
      [](ModuleBase *m, const ServerSpecializeArgs *a) { m->postServerSpecialize(a); },
  };
  g_module.init(table, env);
  table->registerModule(table, &abi);
}
