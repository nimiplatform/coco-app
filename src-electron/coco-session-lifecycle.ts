export interface CocoSessionLifecycleOptions {
  readonly onClearCredentials?: () => Promise<void> | void;
  readonly resetRenderer: () => void;
}

export interface CocoSessionLifecycleController {
  readonly onSessionInvalidated: () => void;
}

export function createCocoSessionLifecycleHandlers(
  options: CocoSessionLifecycleOptions,
): CocoSessionLifecycleController {
  return {
    onSessionInvalidated(): void {
      void Promise.resolve(options.onClearCredentials?.()).finally(() => {
        options.resetRenderer();
      });
    },
  };
}
