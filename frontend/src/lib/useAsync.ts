import { useCallback, useEffect, useState, type DependencyList } from "react";
import { errorMessage, httpStatusOf } from "./api";

export type AsyncState<T> =
  | { status: "loading"; data: undefined; error: undefined; httpStatus: undefined }
  | { status: "success"; data: T; error: undefined; httpStatus: undefined }
  | { status: "error"; data: undefined; error: string; httpStatus: number | undefined };

/** Runs a loader whenever `deps` change, cancelling stale requests. Exposes retry(). */
export function useAsync<T>(loader: (signal: AbortSignal) => Promise<T>, deps: DependencyList): AsyncState<T> & { retry: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading", data: undefined, error: undefined, httpStatus: undefined });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading", data: undefined, error: undefined, httpStatus: undefined });
    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: "success", data, error: undefined, httpStatus: undefined });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", data: undefined, error: errorMessage(error), httpStatus: httpStatusOf(error) });
      });
    return () => controller.abort();
    // The caller controls when the loader reruns through deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
