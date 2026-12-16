// The smallest part of the Zygisk module interface SlimeQuest needs, written for SlimeQuest.
//
// Zygisk calls the exported zygisk_module_entry(table, env) in every app process. The module answers
// with table->registerModule(table, &abi), where abi holds the API version, the module object and four
// callbacks. The layout follows Magisk's published zygisk.hpp (API 4).
#pragma once

#include <jni.h>
#include <sys/types.h>

namespace zygisk {

/** Arguments of app specialization. Only the required fields (the same in all Android versions). */
struct AppSpecializeArgs {
  jint &uid;
  jint &gid;
  jintArray &gids;
  jint &runtime_flags;
  jobjectArray &rlimits;
  jint &mount_external;
  jstring &se_info;
  jstring &nice_name;
  jstring &instruction_set;
  jstring &app_data_dir;
  AppSpecializeArgs() = delete;
};
/** Arguments of system_server specialization: opaque, never read by SlimeQuest. */
struct ServerSpecializeArgs;

enum Option : int { FORCE_DENYLIST_UNMOUNT = 0, DLCLOSE_MODULE_LIBRARY = 1 };

class ModuleBase {
 public:
  virtual ~ModuleBase() = default;
  virtual void preAppSpecialize(AppSpecializeArgs *) {}
  virtual void postAppSpecialize(const AppSpecializeArgs *) {}
  virtual void preServerSpecialize(ServerSpecializeArgs *) {}
  virtual void postServerSpecialize(const ServerSpecializeArgs *) {}
};

/** What a module gives Zygisk: version, module and the four callbacks, in this order. */
struct module_abi {
  long api_version;
  ModuleBase *impl;
  void (*preAppSpecialize)(ModuleBase *, AppSpecializeArgs *);
  void (*postAppSpecialize)(ModuleBase *, const AppSpecializeArgs *);
  void (*preServerSpecialize)(ModuleBase *, ServerSpecializeArgs *);
  void (*postServerSpecialize)(ModuleBase *, const ServerSpecializeArgs *);
};

/** What Zygisk gives a module, in the published order. Members may be null on another host. */
struct api_table {
  void *impl;
  bool (*registerModule)(api_table *, module_abi *);
  void (*hookJniNativeMethods)(JNIEnv *, const char *, JNINativeMethod *, int);
  void (*pltHookRegister)(dev_t, ino_t, const char *, void *, void **);
  bool (*exemptFd)(int);
  bool (*pltHookCommit)();
  int (*connectCompanion)(void *impl);
  void (*setOption)(void *impl, Option);
  int (*getModuleDir)(void *impl);
};

/** API version 4 (supported by Magisk's Zygisk, ReZygisk and NeoZygisk). */
constexpr long kApiVersion = 4;

}  // namespace zygisk
