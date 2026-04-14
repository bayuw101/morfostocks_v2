"use client";

import * as React from "react";
import { BellRing, Search, SlidersHorizontal } from "lucide-react";
import { useToast } from "@/components/providers/toast-provider";
import { InputGroup, InputGroupItem } from "@/components/ui/input-group";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextField } from "@/components/ui/text-field";
import { SelectField } from "@/components/ui/select-field";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function PatternsShowcase() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = React.useState("overview");
  const [keyword, setKeyword] = React.useState("BBCA");
  const [market, setMarket] = React.useState("all");
  const [mode, setMode] = React.useState("swing");
  const [frequency, setFrequency] = React.useState("daily");
  const [from, setFrom] = React.useState<Date | null>(new Date(2026, 2, 1));
  const [to, setTo] = React.useState<Date | null>(new Date(2026, 2, 16));
  const [modalOpen, setModalOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  return (
    <div className="space-y-10">
      <SectionHeading
        eyebrow="Patterns"
        title="Core UI patterns yang harus mirip keluarga Morfostocks lama"
        description="Halaman ini jadi tempat audit visual sebelum komponen dipakai ke halaman domain. Semua pola di sini dibuat reusable, bukan demo disposable."
      />

      <Tabs value={activeTab} defaultValue="overview" onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="filters">Filters</TabsTrigger>
          <TabsTrigger value="states">States</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <Panel className="p-6">
            <SectionHeading
              eyebrow="Tabs"
              title="Tabs yang lebih padat, sederhana, dan dekat ke Morfostocks lama"
              description="Mode switch seperti daily, weekly, monthly harus cepat terbaca dan tidak terasa seperti komponen demo."
            />

            <div className="mt-6 grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
              <Tabs defaultValue="individual">
                <TabsList>
                  <TabsTrigger value="individual">Individual</TabsTrigger>
                  <TabsTrigger value="aggregate">Aggregate</TabsTrigger>
                  <TabsTrigger value="foreign">Foreign</TabsTrigger>
                </TabsList>
                <TabsContent value="individual">
                  <div className="rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4 text-sm text-[color:var(--muted-foreground)]">
                    Tab utama ini cocok untuk switch analysis mode yang sering dipakai.
                  </div>
                </TabsContent>
                <TabsContent value="aggregate" />
                <TabsContent value="foreign" />
              </Tabs>

              <Panel tone="muted" className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
                  Frequency switch
                </p>
                <Tabs value={frequency} defaultValue="daily" onValueChange={setFrequency}>
                  <TabsList className="mt-3">
                    <TabsTrigger value="daily">Daily</TabsTrigger>
                    <TabsTrigger value="weekly">Weekly</TabsTrigger>
                    <TabsTrigger value="monthly">Monthly</TabsTrigger>
                  </TabsList>
                  <TabsContent value="daily" className="pt-3">
                    <div className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm text-[color:var(--muted-foreground)]">
                      Daily cocok untuk intraday rhythm dan reading terbaru.
                    </div>
                  </TabsContent>
                  <TabsContent value="weekly" className="pt-3">
                    <div className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm text-[color:var(--muted-foreground)]">
                      Weekly lebih stabil untuk melihat rotasi dan continuity.
                    </div>
                  </TabsContent>
                  <TabsContent value="monthly" className="pt-3">
                    <div className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm text-[color:var(--muted-foreground)]">
                      Monthly dipakai saat kita butuh membaca struktur yang lebih besar.
                    </div>
                  </TabsContent>
                </Tabs>
              </Panel>
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="filters" className="space-y-6">
          <InputGroup
            title="Filter group"
            description="Pola filter bar ini dibuat untuk pages seperti collector, ownership, atau brokerflow yang punya banyak kontrol tapi harus tetap tenang."
          >
            <InputGroupItem span="wide">
              <TextField
                label="Keyword / Symbol"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                prefix={<Search className="h-4 w-4" />}
                helperText="Gunakan pola ini untuk emiten, broker, atau investor search."
              />
            </InputGroupItem>

            <InputGroupItem span="third">
              <SelectField
                label="Market scope"
                value={market}
                onChange={(event) => setMarket(event.target.value)}
                options={[
                  { label: "All market", value: "all" },
                  { label: "First liner", value: "first-liner" },
                  { label: "Second liner", value: "second-liner" },
                  { label: "Third liner", value: "third-liner" },
                ]}
                startAdornment={<SlidersHorizontal className="h-4 w-4" />}
              />
            </InputGroupItem>

            <InputGroupItem span="third">
              <SelectField
                label="Strategy mode"
                value={mode}
                onChange={(event) => setMode(event.target.value)}
                options={[
                  { label: "Swing", value: "swing" },
                  { label: "Position", value: "position" },
                  { label: "Intraday", value: "intraday" },
                ]}
              />
            </InputGroupItem>

            <InputGroupItem span="half">
              <DateRangePicker
                label="Analysis window"
                from={from}
                to={to}
                onChange={(nextFrom, nextTo) => {
                  setFrom(nextFrom);
                  setTo(nextTo);
                }}
                helperText="Gunakan untuk collector date range atau analysis scope."
              />
            </InputGroupItem>

            <InputGroupItem span="half" className="flex items-end gap-2">
              <Button className="w-full md:w-auto">Apply filters</Button>
              <Button
                variant="secondary"
                className="w-full md:w-auto"
                onClick={() => {
                  setKeyword("");
                  setMarket("all");
                  setMode("swing");
                  setFrom(null);
                  setTo(null);
                }}
              >
                Reset
              </Button>
            </InputGroupItem>
          </InputGroup>
        </TabsContent>

        <TabsContent value="states" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
            <Panel className="p-6">
              <SectionHeading
                eyebrow="Feedback"
                title="Alert, toast, progress, dan confirm flow"
                description="State feedback ini sekarang sudah siap untuk workflow nyata: inline alert, ephemeral toast, dan destructive confirmation."
              />

              <div className="mt-6 space-y-4">
                <Alert
                  tone="info"
                  title="Collector queue is warming up"
                  description="Gunakan variant ini untuk informasi netral yang perlu terlihat, tapi tidak mengganggu ritme kerja."
                />
                <Alert
                  tone="success"
                  title="Broker snapshot synced"
                  description="Success state dibuat ringan supaya tetap terasa profesional dan tidak berisik."
                />
                <Alert
                  tone="warning"
                  title="Market calendar is incomplete"
                  description="Warning state dipakai saat data masih usable, tapi perlu perhatian operator."
                  action={
                    <Button variant="secondary" size="sm">
                      Review
                    </Button>
                  }
                />
                <Alert
                  tone="error"
                  title="Collector token has expired"
                  description="Error alert dipakai saat action user memang dibutuhkan, bukan hanya untuk memberi tahu."
                  action={
                    <Button variant="danger" size="sm">
                      Reconnect
                    </Button>
                  }
                />

                <div className="rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
                  <Progress
                    label="Collector orchestration"
                    helperText="12 dari 16 sync step sudah selesai."
                    value={75}
                  />
                  <Progress
                    className="mt-4"
                    label="Pattern parity pass"
                    helperText="UI foundation menuju parity dengan old Morfostocks."
                    value={68}
                  />
                </div>

                <div className="rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
                  <p className="text-sm font-semibold text-[color:var(--foreground)]">Toast samples</p>
                  <p className="mt-1 text-sm leading-6 text-[color:var(--muted-foreground)]">
                    Toast dipakai untuk feedback singkat yang tidak perlu memecah fokus user dari workspace.
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        toast({
                          tone: "success",
                          title: "Snapshot synced",
                          description: "Broker summary terbaru sudah masuk ke local cache.",
                        })
                      }
                    >
                      Success toast
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        toast({
                          tone: "info",
                          title: "Export queued",
                          description: "File akan tersedia beberapa saat lagi.",
                          action: {
                            label: "View queue",
                            onClick: () => {},
                          },
                        })
                      }
                    >
                      Info toast
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        toast({
                          tone: "error",
                          title: "Sync failed",
                          description: "Koneksi ke upstream timeout. Perlu rerun collector.",
                        })
                      }
                    >
                      Error toast
                    </Button>
                  </div>
                </div>
              </div>
            </Panel>

            <Panel className="p-6">
              <SectionHeading
                eyebrow="Overlay"
                title="Modal dan confirm dialog"
                description="Modal sekarang dipisahkan jelas dari confirm dialog supaya destructive flow tidak lagi numpang di modal biasa."
              />

              <div className="mt-6 rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]">
                    <BellRing className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[color:var(--foreground)]">
                      Confirm collector rerun
                    </p>
                    <p className="mt-1 text-sm leading-6 text-[color:var(--muted-foreground)]">
                      Pattern ini cocok untuk destructive confirmation atau short action form.
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button onClick={() => setModalOpen(true)}>Open sample modal</Button>
                  <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                    Open confirm dialog
                  </Button>
                </div>
              </div>
            </Panel>
          </div>

          <Panel className="p-6">
            <SectionHeading
              eyebrow="Field states"
              title="Valid, helper, dan error state"
              description="Ini penting supaya semua screen form tetap konsisten saat nanti auth, settings, dan collectors masuk."
            />

            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              <TextField
                label="Stockbit username"
                defaultValue="research.desk"
                valid
                helperText="State valid tetap subtle, tidak berisik."
              />
              <TextField
                label="Auth token"
                defaultValue="temporary-token"
                helperText="Helper text dipakai untuk instruksi singkat."
                suffix={<BellRing className="h-4 w-4" />}
              />
              <TextField
                label="Broker code"
                defaultValue="???"
                error="Broker code harus 2 karakter."
              />
            </div>
          </Panel>
        </TabsContent>
      </Tabs>

      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Re-run collector batch"
        description="Gunakan modal ini untuk action yang butuh konfirmasi cepat tanpa memecah fokus user dari workspace."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setModalOpen(false)}>Confirm run</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4 text-sm leading-6 text-[color:var(--muted-foreground)]">
            Batch ini akan menjalankan ulang sinkronisasi untuk broker summary, transaction delta,
            dan integrity checks dalam satu scope tanggal.
          </div>

          <Progress
            label="Pre-flight validation"
            helperText="Semua dependency utama sudah tersedia."
            value={92}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        tone="danger"
        title="Delete cached collector snapshot"
        description="Gunakan confirm dialog untuk aksi yang benar-benar butuh keputusan sadar dari user."
        confirmLabel="Delete snapshot"
        onConfirm={() => {
          toast({
            tone: "warning",
            title: "Snapshot removed",
            description: "Cached snapshot sudah dibersihkan dari workspace lokal.",
          });
        }}
        details="Snapshot yang dihapus akan dipaksa rebuild ulang saat collector berikutnya berjalan. Ini aman untuk demo, tapi di flow nyata perlu penjelasan yang eksplisit seperti ini."
      />
    </div>
  );
}
