import { useCallback, useEffect, useState } from "react";
import { checkLink } from "./apiClient.js";

export type LinkCheckState =
  | { kind: "empty" }
  | { kind: "checking" }
  | { kind: "accessible"; message: string }
  | { kind: "inaccessible"; message: string };

const TYPING_PAUSE_MILLISECONDS = 700;

export function useLinkCheck(url: string): { state: LinkCheckState; recheck: () => void } {
  const [state, setState] = useState<LinkCheckState>({ kind: "empty" });
  const [recheckCounter, setRecheckCounter] = useState(0);

  useEffect(() => {
    if (url.trim().length === 0) {
      setState({ kind: "empty" });
      return;
    }
    let isOutdated = false;
    setState({ kind: "checking" });
    const timer = setTimeout(() => {
      checkLink(url)
        .then((result) => {
          if (!isOutdated) setState({ kind: result.accessible ? "accessible" : "inaccessible", message: result.message });
        })
        .catch((error: Error) => {
          if (!isOutdated) setState({ kind: "inaccessible", message: error.message });
        });
    }, TYPING_PAUSE_MILLISECONDS);
    return () => {
      isOutdated = true;
      clearTimeout(timer);
    };
  }, [url, recheckCounter]);

  const recheck = useCallback(() => setRecheckCounter((counter) => counter + 1), []);
  return { state, recheck };
}
