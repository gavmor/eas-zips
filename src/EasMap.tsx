import { LoadingOverlay, Group, Loader, Text } from "@mantine/core";
import { useDebouncedValue, useElementSize } from "@mantine/hooks";
import { useEffect, useRef, useState } from "preact/hooks";
import embed from "vega-embed";
import type { EasData } from "./data";
import type { Positions } from "./schema";
import { buildSpec } from "./spec";

interface Props extends EasData {
  counts: Map<string, number>;
  /** warped positions; omit for plain Albers USA */
  pos?: Positions | null;
  dark: boolean;
  show: { current: boolean; former: boolean };
  /** a warp is in flight */
  busy: boolean;
  loading: boolean;
  /** errors from loading or warping, shown above the chart */
  error: string;
}

/** The Vega-Lite map. Owns the embed lifecycle and responsive sizing. */
export function EasMap(p: Props) {
  const { ref: boxRef, width } = useElementSize();
  const [w] = useDebouncedValue(width, 150);
  const el = useRef<HTMLDivElement>(null);
  const [embedError, setEmbedError] = useState("");

  useEffect(() => {
    if (!el.current || !p.rows.length || w < 200) return;
    let cancelled = false;
    let finalize: (() => void) | undefined;
    const spec = buildSpec(p.rows, p.airports, p.counts, {
      width: Math.round(w),
      dark: p.dark,
      pos: p.pos ?? undefined,
      routes: p.routes,
      show: p.show,
    });
    embed(el.current, spec as never, { actions: false, renderer: "canvas" })
      .then((result) => {
        // The effect may have been superseded while embed was in flight.
        if (cancelled) result.finalize();
        else finalize = () => result.finalize();
      })
      .catch((e) => !cancelled && setEmbedError(String(e)));
    return () => {
      cancelled = true;
      finalize?.();
    };
  }, [p.rows, p.airports, p.routes, p.counts, p.pos, p.dark, p.show, w]);

  const error = p.error || embedError;
  return (
    <div ref={boxRef} style={{ width: "100%", minHeight: 240, position: "relative" }}>
      <LoadingOverlay
        visible={p.busy}
        zIndex={5}
        overlayProps={{ blur: 1, opacity: 0.3 }}
        loaderProps={{ type: "dots" }}
      />
      {error && <Text c="red">{error}</Text>}
      {p.loading && (
        <Group justify="center" p="xl">
          <Loader />
        </Group>
      )}
      <div ref={el} />
    </div>
  );
}
