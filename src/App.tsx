import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Accordion,
  ActionIcon,
  AppShell,
  Badge,
  Button,
  Card,
  Container,
  FileButton,
  Grid,
  Group,
  Loader,
  LoadingOverlay,
  Progress,
  Stack,
  Switch,
  Text,
  Textarea,
  Title,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { useDebouncedValue, useElementSize } from "@mantine/hooks";
import { IconDice5, IconFileUpload, IconMoon, IconSun, IconTrash } from "@tabler/icons-react";
import { autoType, csvParse } from "d3-dsv";
import embed from "vega-embed";
import { project, type Pt } from "./diffusion";
import { airportKey, buildSpec, type Airport, type Positions, type Route } from "./spec";
import type { WarpRequest, WarpResponse } from "./warp.worker";
import { extractZips, summarize, type EasClass, type ZctaRow } from "./zips";

const base = import.meta.env.BASE_URL;
const CELL = 28;

async function loadCsv<T extends object>(name: string): Promise<T[]> {
  const text = await (await fetch(`${base}data/${name}`)).text();
  return csvParse(text, (d) => {
    const row = autoType(d) as Record<string, unknown>;
    if ("zcta" in row) row.zcta = String(d.zcta).padStart(5, "0");
    return row as T;
  });
}

const CLASSES: { id: EasClass; label: string; color: string }[] = [
  { id: "served", label: "Near a current EAS airport", color: "#1b9e77" },
  { id: "former", label: "Only near a former EAS airport", color: "#d95f02" },
  { id: "neither", label: "Near no EAS airport", color: "#7570b3" },
];

export function App() {
  const [rows, setRows] = useState<ZctaRow[]>([]);
  const [airports, setAirports] = useState<Airport[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [showCurrent, setShowCurrent] = useState(true);
  const [showFormer, setShowFormer] = useState(true);
  const [text, setText] = useState("");
  const [padShort, setPadShort] = useState(false);
  const [diffuse, setDiffuse] = useState(false);
  const [warp, setWarp] = useState<Positions | null>(null);
  const [warping, setWarping] = useState(false);
  const [err, setErr] = useState("");
  const el = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | null>(null);
  const { ref: boxRef, width } = useElementSize();
  const [w] = useDebouncedValue(width, 150);
  const { toggleColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light");

  useEffect(() => {
    Promise.all([
      loadCsv<ZctaRow>("zcta_eas.csv"),
      loadCsv<Airport>("eas_airports.csv"),
      loadCsv<Route>("eas_routes.csv"),
    ])
      .then(([r, a, rt]) => {
        setRows(r);
        setAirports(a);
        setRoutes(rt);
      })
      .catch((e) => setErr(String(e)));
  }, []);

  const table = useMemo(() => new Map(rows.map((r) => [r.zcta, r])), [rows]);
  const [dText] = useDebouncedValue(text, 250);
  const summary = useMemo(
    () => summarize(extractZips(dText, padShort), table),
    [dText, padShort, table],
  );

  const routeStats = useMemo(() => {
    const cur = routes.filter((r) => r.status !== "former");
    return {
      current: cur.length,
      former: routes.length - cur.length,
      pax: cur.reduce((s, r) => s + (r.pax_2024 || 0), 0),
    };
  }, [routes]);

  // Everything the diffusion mesh needs, in Albers-USA pixels.
  const pts = useMemo(() => {
    const out: Pt[] = [];
    for (const r of rows) {
      const p = project(r.lon, r.lat);
      if (p) out.push({ id: r.zcta, x: p[0], y: p[1] });
    }
    for (const a of airports) {
      const p = project(a.lon, a.lat);
      if (p) out.push({ id: airportKey(a), x: p[0], y: p[1] });
    }
    for (const r of routes) {
      const p = project(r.hlon, r.hlat);
      if (p) out.push({ id: `apt:${r.hub_ident}`, x: p[0], y: p[1] });
    }
    return out;
  }, [rows, airports, routes]);

  // Recompute the warp (in a worker; go-cart takes tens of seconds) when the data changes.
  useEffect(() => {
    worker.current?.terminate();
    worker.current = null;
    if (!diffuse || !pts.length || !summary.matched) {
      setWarping(false);
      if (!diffuse) setWarp(null);
      return;
    }
    setWarping(true);
    const wk = new Worker(new URL("./warp.worker.ts", import.meta.url), { type: "module" });
    worker.current = wk;
    wk.onmessage = (ev: MessageEvent<WarpResponse>) => {
      setWarping(false);
      if (ev.data.ok) setWarp(new Map(ev.data.pos.map(([id, x, y]) => [id, [x, y]])));
      else setErr(ev.data.error);
    };
    wk.onerror = (e) => {
      setWarping(false);
      setErr(e.message);
    };
    const req: WarpRequest = { pts, weight: [...summary.counts], cell: CELL };
    wk.postMessage(req);
    return () => wk.terminate();
  }, [diffuse, pts, summary]);

  useEffect(() => {
    if (!el.current || !rows.length || w < 200) return;
    const spec = buildSpec(rows, airports, summary.counts, {
      width: Math.round(w),
      dark: scheme === "dark",
      pos: diffuse && warp ? warp : undefined,
      routes,
      show: { current: showCurrent, former: showFormer },
    });
    embed(el.current, spec as never, { actions: false, renderer: "canvas" }).catch((e) =>
      setErr(String(e)),
    );
  }, [rows, airports, routes, summary, w, scheme, warp, diffuse, showCurrent, showFormer]);

  const pct = (n: number) => (summary.matched ? (100 * n) / summary.matched : 0);
  const sample = () =>
    setText(
      Array.from({ length: 5000 }, () => rows[Math.floor(Math.random() * rows.length)].zcta).join(
        "\n",
      ),
    );

  return (
    <AppShell header={{ height: 56 }} padding="md">
      <AppShell.Header>
        <Container size="xl" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Title order={3} fz={{ base: "md", sm: "xl" }} lineClamp={1}>
              Essential Air Service routes
            </Title>
            <ActionIcon
              variant="default"
              size="lg"
              aria-label="Toggle color scheme"
              onClick={() => toggleColorScheme()}
            >
              {scheme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
            </ActionIcon>
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main>
        <Container size="xl" p={0}>
          <Grid gutter="md">
            <Grid.Col span={{ base: 12, md: 8 }}>
              <Card withBorder p="xs">
                <Group px="xs" pb="xs" gap="lg" wrap="wrap">
                  <Switch
                    checked={showCurrent}
                    onChange={(e) => setShowCurrent(e.currentTarget.checked)}
                    label={`Current routes (${routeStats.current})`}
                  />
                  <Switch
                    checked={showFormer}
                    onChange={(e) => setShowFormer(e.currentTarget.checked)}
                    label={`Former routes (${routeStats.former})`}
                  />
                  {warping && (
                    <Group gap="xs">
                      <Loader size="xs" />
                      <Text size="xs" c="dimmed">
                        warping, ~30 s
                      </Text>
                    </Group>
                  )}
                </Group>
                <div ref={boxRef} style={{ width: "100%", minHeight: 240, position: "relative" }}>
                  <LoadingOverlay
                    visible={warping}
                    zIndex={5}
                    overlayProps={{ blur: 1, opacity: 0.3 }}
                    loaderProps={{ type: "dots" }}
                  />
                  {err && <Text c="red">{err}</Text>}
                  {!rows.length && !err && (
                    <Group justify="center" p="xl">
                      <Loader />
                    </Group>
                  )}
                  <div ref={el} />
                </div>
              </Card>
              <Text size="xs" c="dimmed" mt="xs">
                Routes are hub links: each EAS community to its subsidized hub(s), drawn as straight
                lines. Current-route thickness is 2024 passengers (both directions) from BTS T-100
                Domestic Market; former routes are dashed and thin. EAS lists come from Wikipedia's
                article, so the former list is likely incomplete, and T-100 shows 0 for routes that
                are new or not yet reported.
              </Text>
            </Grid.Col>

            <Grid.Col span={{ base: 12, md: 4 }}>
              <Stack gap="md">
                <Card withBorder>
                  <Text fw={600}>At a glance</Text>
                  <Text size="sm" mt={4}>
                    {routeStats.current} current hub links carried{" "}
                    <b>{routeStats.pax.toLocaleString()}</b> passengers in 2024.
                  </Text>
                </Card>

                <Accordion variant="separated" radius="md" chevronPosition="right">
                  <Accordion.Item value="zips">
                    <Accordion.Control>
                      <Group gap="xs">
                        <Text fw={600}>Overlay your ZIP codes</Text>
                        <Badge variant="light" size="sm">
                          optional
                        </Badge>
                        {summary.matched > 0 && (
                          <Badge variant="light" color="teal" size="sm">
                            {summary.matched.toLocaleString()} mapped
                          </Badge>
                        )}
                      </Group>
                    </Accordion.Control>
                    <Accordion.Panel>
                      <Stack gap="sm">
                        <Text size="sm" c="dimmed">
                          One per person, any separators; ZIP+4 is fine. Processed in your browser;
                          nothing is uploaded.
                        </Text>
                        <Textarea
                          value={text}
                          autosize
                          minRows={5}
                          maxRows={10}
                          placeholder={"94041\n02139\n83001, 59301-1234"}
                          styles={{ input: { fontFamily: "monospace" } }}
                          onChange={(e) => setText(e.currentTarget.value)}
                        />
                        <Switch
                          checked={padShort}
                          onChange={(e) => setPadShort(e.currentTarget.checked)}
                          label="Restore dropped leading zero on 4-digit codes"
                        />
                        <Group gap="xs">
                          <FileButton
                            accept=".csv,.txt,text/*"
                            onChange={(f) => f?.text().then(setText)}
                          >
                            {(p) => (
                              <Button
                                {...p}
                                variant="light"
                                leftSection={<IconFileUpload size={16} />}
                              >
                                Load file
                              </Button>
                            )}
                          </FileButton>
                          <Button
                            variant="subtle"
                            leftSection={<IconDice5 size={16} />}
                            disabled={!rows.length}
                            onClick={sample}
                          >
                            Try sample
                          </Button>
                          <Button
                            variant="subtle"
                            color="gray"
                            leftSection={<IconTrash size={16} />}
                            disabled={!text}
                            onClick={() => setText("")}
                          >
                            Clear
                          </Button>
                        </Group>
                        <Group gap="xs">
                          <Badge variant="light">{summary.total.toLocaleString()} read</Badge>
                          {summary.unmatched.length > 0 && (
                            <Tooltip
                              multiline
                              w={260}
                              label={summary.unmatched.slice(0, 40).join(", ")}
                            >
                              <Badge variant="light" color="yellow">
                                {summary.unmatched.length} unmatched (e.g. PO-box ZIPs)
                              </Badge>
                            </Tooltip>
                          )}
                        </Group>

                        <Switch
                          checked={diffuse}
                          disabled={!summary.matched}
                          onChange={(e) => setDiffuse(e.currentTarget.checked)}
                          label="Contiguous diffusion"
                          description={
                            summary.matched
                              ? "Resize the map so area follows your headcount"
                              : "Add ZIP codes to enable"
                          }
                        />

                        {summary.matched > 0 && (
                          <Stack gap="md" mt="xs">
                            <Text fw={600}>Where they are</Text>
                            {CLASSES.map((c) => {
                              const t = summary.byClass[c.id];
                              return (
                                <div key={c.id}>
                                  <Group justify="space-between" wrap="nowrap" gap="xs">
                                    <Text size="sm">{c.label}</Text>
                                    <Text size="sm" fw={600}>
                                      {t.individuals.toLocaleString()} (
                                      {pct(t.individuals).toFixed(1)}%)
                                    </Text>
                                  </Group>
                                  <Progress
                                    value={pct(t.individuals)}
                                    color={c.color}
                                    size="md"
                                    my={4}
                                  />
                                  <Text size="xs" c="dimmed">
                                    {t.individuals
                                      ? `median ${t.medianMilesToCurrent.toFixed(0)} mi to a current EAS airport`
                                      : "none"}
                                  </Text>
                                </div>
                              );
                            })}
                            <Text size="xs" c="dimmed">
                              Distance is straight-line from ZIP centroid to airport, 50 mi
                              threshold. Diffusion uses the flow-based method of Gastner, Seguy
                              &amp; More (2018) on a coarse grid; dots are interpolated inside their
                              warped cell.
                            </Text>
                          </Stack>
                        )}
                      </Stack>
                    </Accordion.Panel>
                  </Accordion.Item>
                </Accordion>
              </Stack>
            </Grid.Col>
          </Grid>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
