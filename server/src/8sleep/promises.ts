// This was copied straight from the @eight/promises packages
// I was concerned they might remove the packages from npm if they want to prevent people from researching free-sleep
//
// So I made a copy of their packages here, so we don't depend on being able to install
// @eight/promises && @eight/promise-streams

type NodeCallback<T> = (err?: Error | null, result?: T) => void;

export type CancellablePromise<T> = Promise<T> & { cancel: () => void };

/** Wraps a Node-style callback function in a Promise. */
export function toPromise<T = unknown>(func: (callback: NodeCallback<T>) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    func((err, result) => {
      if (err) {
        reject(err);
      } else {
        resolve(result as T);
      }
    });
  });
}

/** Resolves after the given delay. The returned promise can be cancelled early, resolving it immediately. */
export function wait(milliseconds: number): CancellablePromise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resolveWait: (() => void) | undefined;
  const ret = new Promise<void>(res => {
    timer = setTimeout(res, milliseconds);
    resolveWait = res;
  });
  return Object.assign(ret, {
    cancel: () => {
      clearTimeout(timer);
      resolveWait?.();
    },
  });
}
