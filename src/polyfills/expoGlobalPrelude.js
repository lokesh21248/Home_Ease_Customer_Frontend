/**
 * Metro prelude polyfill executed before React Native setup-env and Expo runtime modules.
 * Guarantees globalThis.expo and globalThis.expo.EventEmitter exist before @expo/metro-runtime
 * or expo-asset evaluates expo-modules-core when native JSI globals are absent (e.g. mismatched Expo Go).
 */
(function installExpoGlobalPrelude(globalScope) {
  const root =
    typeof globalThis !== 'undefined' ? globalThis : globalScope;
  if (!root) {
    return;
  }

  const existing = root.expo;
  if (
    existing &&
    existing.EventEmitter &&
    existing.NativeModule &&
    existing.SharedObject &&
    existing.SharedRef
  ) {
    return;
  }

  // Prefer native JSI installation if ExpoModulesCore TurboModule is already mounted.
  try {
    if (typeof root.__turboModuleProxy === 'function') {
      const coreModule = root.__turboModuleProxy('ExpoModulesCore');
      if (coreModule && typeof coreModule.installModules === 'function') {
        coreModule.installModules();
      }
    }
  } catch {
    // Native TurboModule unavailable in this host runtime; fall back to JS shims below.
  }

  if (
    root.expo &&
    root.expo.EventEmitter &&
    root.expo.NativeModule &&
    root.expo.SharedObject &&
    root.expo.SharedRef
  ) {
    return;
  }

  class ExpoEventEmitter {
    addListener(eventName, listener) {
      if (!this.listeners) {
        this.listeners = new Map();
      }
      let set = this.listeners.get(eventName);
      if (!set) {
        set = new Set();
        this.listeners.set(eventName, set);
      }
      const prevCount = set.size;
      set.add(listener);
      if (prevCount === 0 && set.size === 1) {
        this.startObserving(eventName);
      }
      return {
        remove: () => {
          this.removeListener(eventName, listener);
        },
      };
    }

    removeListener(eventName, listener) {
      const set = this.listeners ? this.listeners.get(eventName) : undefined;
      const removed = set ? set.delete(listener) : false;
      if (removed && set.size === 0) {
        this.stopObserving(eventName);
      }
    }

    removeAllListeners(eventName) {
      const prevCount = this.listenerCount(eventName);
      if (this.listeners && this.listeners.has(eventName)) {
        this.listeners.get(eventName).clear();
      }
      if (prevCount > 0) {
        this.stopObserving(eventName);
      }
    }

    emit(eventName, ...args) {
      const set = this.listeners ? this.listeners.get(eventName) : undefined;
      if (!set) {
        return;
      }
      new Set(set).forEach((listener) => {
        try {
          listener(...args);
        } catch (err) {
          if (typeof console !== 'undefined' && typeof console.error === 'function') {
            console.error(err);
          }
        }
      });
    }

    listenerCount(eventName) {
      const set = this.listeners ? this.listeners.get(eventName) : undefined;
      return set ? set.size : 0;
    }

    startObserving() {}

    stopObserving() {}
  }

  class ExpoNativeModule extends ExpoEventEmitter {}

  class ExpoSharedObject extends ExpoEventEmitter {
    release() {}
  }

  class ExpoSharedRef extends ExpoSharedObject {
    constructor(...args) {
      super(...args);
      this.nativeRefType = 'unknown';
    }
  }

  const fallbackUuidV4 = () =>
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });

  if (!root.expo) {
    root.expo = {
      EventEmitter: ExpoEventEmitter,
      NativeModule: ExpoNativeModule,
      SharedObject: ExpoSharedObject,
      SharedRef: ExpoSharedRef,
      modules: {},
      uuidv4: fallbackUuidV4,
      uuidv5: () => '',
      getViewConfig: () => {
        throw new Error('getViewConfig is not implemented in fallback mode');
      },
      reloadAppAsync: async () => {},
      expoModulesCoreVersion: '58.0.30',
      cacheDir: undefined,
      documentsDir: undefined,
      isRunningOnQuest: false,
      installOnUIRuntime: () => {},
    };
  } else {
    if (!root.expo.EventEmitter) root.expo.EventEmitter = ExpoEventEmitter;
    if (!root.expo.NativeModule) root.expo.NativeModule = ExpoNativeModule;
    if (!root.expo.SharedObject) root.expo.SharedObject = ExpoSharedObject;
    if (!root.expo.SharedRef) root.expo.SharedRef = ExpoSharedRef;
    if (!root.expo.modules) root.expo.modules = {};
    if (!root.expo.uuidv4) root.expo.uuidv4 = fallbackUuidV4;
    if (!root.expo.uuidv5) root.expo.uuidv5 = () => '';
  }
})(
  typeof globalThis !== 'undefined'
    ? globalThis
    : typeof global !== 'undefined'
      ? global
      : typeof window !== 'undefined'
        ? window
        : this
);

