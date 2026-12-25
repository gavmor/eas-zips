import {
  ActionIcon,
  AppShell,
  Card,
  Container,
  Grid,
  Group,
  Loader,
  Stack,
  Switch,
  Text,
  Title,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { IconMoon, IconSun } from "@tabler/icons-react";
import { useMemo, useState } from "preact/hooks";
import { useEasData } from "./data";
import { EasMap } from "./EasMap";
import { useWarp } from "./useWarp";
import { useZipOverlay } from "./useZipOverlay";
import { ZipPanel } from "./ZipPanel";

export function App() {
  const data = useEasData();
  const zips = useZipOverlay(data.rows);
  const [showCurrent, setShowCurrent] = useState(true);
  const [showFormer, setShowFormer] = useState(true);
  const show = useMemo(
    () => ({ current: showCurrent, former: showFormer }),
    [showCurrent, showFormer],
  );
  const warp = useWarp(data, zips.summary.counts, zips.diffuse && zips.summary.matched > 0);
  const { toggleColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light");

  const routeStats = useMemo(() => {
    const cur = data.routes.filter((r) => r.status !== "former");
    return {
      current: cur.length,
      former: data.routes.length - cur.length,
      pax: cur.reduce((s, r) => s + (r.pax_2024 || 0), 0),
    };
  }, [data.routes]);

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
                  {warp.warping && (
                    <Group gap="xs">
                      <Loader size="xs" />
                      <Text size="xs" c="dimmed">
                        warping, ~30 s
                      </Text>
                    </Group>
                  )}
                </Group>
                <EasMap
                  {...data}
                  counts={zips.summary.counts}
                  pos={zips.diffuse ? warp.pos : null}
                  dark={scheme === "dark"}
                  show={show}
                  busy={warp.warping}
                  loading={data.loading}
                  error={data.error || warp.error}
                />
              </Card>
              <Text size="xs" c="dimmed" mt="xs">
                Scroll to zoom, drag to pan. Pasting or editing ZIPs, or switching diffusion, resets
                the view. Routes are hub links: each EAS community to its subsidized hub(s), drawn
                as straight lines. Current-route thickness is 2024 passengers (both directions) from
                BTS T-100 Domestic Market; former routes are dashed and thin. EAS lists come from
                Wikipedia's article, so the former list is likely incomplete, and T-100 shows 0 for
                routes that are new or not yet reported.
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
                <ZipPanel rows={data.rows} zips={zips} />
              </Stack>
            </Grid.Col>
          </Grid>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
