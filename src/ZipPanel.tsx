import {
  Accordion,
  Badge,
  Button,
  FileButton,
  Group,
  Progress,
  Stack,
  Switch,
  Text,
  Textarea,
  Tooltip,
} from "@mantine/core";
import { IconDice5, IconFileUpload, IconTrash } from "@tabler/icons-react";
import { THRESHOLD_MI, type EasClass, type ZctaRow } from "./schema";
import type { ZipOverlay } from "./useZipOverlay";

const CLASSES: { id: EasClass; label: string; color: string }[] = [
  { id: "served", label: "Near a current EAS airport", color: "#1b9e77" },
  { id: "former", label: "Only near a former EAS airport", color: "#d95f02" },
  { id: "neither", label: "Near no EAS airport", color: "#7570b3" },
];

/** The collapsible "Overlay your ZIP codes" accordion: input, diffusion switch and results. */
export function ZipPanel({ rows, zips }: { rows: ZctaRow[]; zips: ZipOverlay }) {
  const { text, setText, padShort, setPadShort, diffuse, setDiffuse, summary } = zips;
  const pct = (n: number) => (summary.matched ? (100 * n) / summary.matched : 0);
  const sample = () =>
    setText(
      Array.from({ length: 5000 }, () => rows[Math.floor(Math.random() * rows.length)].zcta).join(
        "\n",
      ),
    );

  return (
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
              One per person, any separators; ZIP+4 is fine. Processed in your browser; nothing is
              uploaded.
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
              <FileButton accept=".csv,.txt,text/*" onChange={(f) => f?.text().then(setText)}>
                {(p) => (
                  <Button {...p} variant="light" leftSection={<IconFileUpload size={16} />}>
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
                <Tooltip multiline w={260} label={summary.unmatched.slice(0, 40).join(", ")}>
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
                          {t.individuals.toLocaleString()} ({pct(t.individuals).toFixed(1)}%)
                        </Text>
                      </Group>
                      <Progress value={pct(t.individuals)} color={c.color} size="md" my={4} />
                      <Text size="xs" c="dimmed">
                        {t.individuals
                          ? `median ${t.medianMilesToCurrent.toFixed(0)} mi to a current EAS airport`
                          : "none"}
                      </Text>
                    </div>
                  );
                })}
                <Text size="xs" c="dimmed">
                  Distance is straight-line from ZIP centroid to airport, {THRESHOLD_MI} mi
                  threshold. Diffusion uses the flow-based method of Gastner, Seguy &amp; More
                  (2018) on a coarse grid; dots are interpolated inside their warped cell.
                </Text>
              </Stack>
            )}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
