import { useDebouncedValue } from "@mantine/hooks";
import { useMemo, useState } from "preact/hooks";
import type { ZctaRow } from "./schema";
import { extractZips, summarize } from "./zips";

/** State of the optional ZIP overlay: the pasted text, its options and the derived summary. */
export function useZipOverlay(rows: ZctaRow[]) {
  const [text, setText] = useState("");
  const [padShort, setPadShort] = useState(false);
  const [diffuse, setDiffuse] = useState(false);
  const [debounced] = useDebouncedValue(text, 250);
  const table = useMemo(() => new Map(rows.map((r) => [r.zcta, r])), [rows]);
  const summary = useMemo(
    () => summarize(extractZips(debounced, padShort), table),
    [debounced, padShort, table],
  );
  return { text, setText, padShort, setPadShort, diffuse, setDiffuse, summary };
}

export type ZipOverlay = ReturnType<typeof useZipOverlay>;
