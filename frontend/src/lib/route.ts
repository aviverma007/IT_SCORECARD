import { useEffect, useState } from "react";
/** "#apps/SAP" → ["apps", "SAP"]. The shell routes on the first part; a tab can use the rest for its own pages. */
export const hashParts = () => window.location.hash.slice(1).split("/").map(decodeURIComponent);
export function useSubRoute(): [string | undefined, (id?: string) => void] {
  const [sub, setSub] = useState(() => hashParts()[1]);
  useEffect(() => {
    const on = () => setSub(hashParts()[1]);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (id?: string) => { const tab = hashParts()[0] || ""; window.location.hash = id ? `${tab}/${encodeURIComponent(id)}` : tab; window.scrollTo({ top: 0 }); };
  return [sub, go];
}
