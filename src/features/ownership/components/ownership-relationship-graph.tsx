"use client";

import * as React from "react";
import * as d3 from "d3";
import { Loader2, Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/cn";

type GraphNode = d3.SimulationNodeDatum & {
  id: string;
  type: "stock" | "investor";
  label: string;
  depth: number;
  percentage?: number;
  investorType?: string;
  localForeignCode?: "D" | "F" | "U";
  iconUrl?: string | null;
  stockName?: string | null;
};

type GraphLink = d3.SimulationLinkDatum<GraphNode> & {
  source: string | GraphNode;
  target: string | GraphNode;
  depth: number;
  width: number;
  percentage: number;
  totalHoldingShares: string;
};

type GraphResponse = {
  center: string;
  mode: "symbol" | "investor";
  nodes: GraphNode[];
  links: GraphLink[];
};

function getGraphPalette(isDark: boolean) {
  return {
    border: isDark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.08)",
    canvas: isDark ? "rgba(15,23,42,0.72)" : "rgba(248,250,252,0.88)",
    canvasStrong: isDark ? "rgba(15,23,42,0.92)" : "rgba(255,255,255,0.96)",
    stockFill: isDark ? "#60a5fa" : "#2563eb",
    stockCore: isDark ? "#93c5fd" : "#3b82f6",
    investorFill: isDark ? "#34d399" : "#0f766e",
    investorCore: isDark ? "#6ee7b7" : "#14b8a6",
    text: isDark ? "#e2e8f0" : "#0f172a",
    textMuted: isDark ? "#94a3b8" : "#64748b",
    link: isDark ? "rgba(148,163,184,0.22)" : "rgba(71,85,105,0.16)",
    linkStrong: isDark ? "rgba(191,219,254,0.48)" : "rgba(37,99,235,0.28)",
    tooltipBg: isDark ? "#081120" : "#ffffff",
    tooltipBorder: isDark ? "#1f2a3a" : "#dbe3ee",
  };
}

function formatShares(value: string) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return value;
  }

  return new Intl.NumberFormat("id-ID").format(numericValue);
}

export function OwnershipRelationshipGraph({
  symbol,
  investor,
  onSelectSymbol,
  onSelectInvestor,
  className,
}: {
  symbol?: string;
  investor?: string;
  onSelectSymbol?: (symbol: string) => void;
  onSelectInvestor?: (investor: string) => void;
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const svgRef = React.useRef<SVGSVGElement>(null);
  const zoomRef = React.useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const renderGraph = React.useCallback(
    (payload: GraphResponse) => {
      const svgElement = svgRef.current;
      const container = containerRef.current;

    if (!svgElement || !container) {
      return;
    }

    const svg = d3.select(svgElement);
    svg.selectAll("*").remove();
    d3.select(container).selectAll("[data-ownership-graph-tooltip]").remove();

    const width = container.clientWidth || 720;
    const height = isFullscreen ? Math.max(window.innerHeight - 120, 720) : 460;

    svg.attr("width", width).attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);

    const isDark =
      document.documentElement.classList.contains("dark") ||
      document.documentElement.getAttribute("data-theme") === "dark";
    const palette = getGraphPalette(isDark);

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.35, 3.5])
      .on("zoom", (event) => {
        graphRoot.attr("transform", event.transform);
      });

    svg.call(zoom as never);
    zoomRef.current = zoom;

    const graphRoot = svg.append("g");

      const simulation = d3
      .forceSimulation<GraphNode>(payload.nodes)
      .force(
        "link",
        d3
          .forceLink<GraphNode, GraphLink>(payload.links)
          .id((node) => node.id)
          .distance((link) => (link.depth === 1 ? 110 : 148)),
      )
      .force("charge", d3.forceManyBody().strength(-260))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force(
        "collision",
        d3
          .forceCollide<GraphNode>()
          .radius((node) => (node.depth === 0 ? 48 : node.type === "stock" ? 42 : 28)),
      );

      const link = graphRoot
      .append("g")
      .attr("stroke-linecap", "round")
      .selectAll("line")
      .data(payload.links)
      .enter()
      .append("line")
      .attr("stroke", (d) => (d.depth === 1 ? palette.linkStrong : palette.link))
      .attr("stroke-width", (d) => d.width)
      .attr("stroke-opacity", (d) => (d.depth === 1 ? 0.72 : 0.34));

      const node = graphRoot
      .append("g")
      .selectAll<SVGGElement, GraphNode>("g")
      .data(payload.nodes)
      .enter()
      .append("g")
      .attr("cursor", "pointer")
      .call(
        d3
          .drag<SVGGElement, GraphNode>()
          .on("start", (event, d) => {
            if (!event.active) {
              simulation.alphaTarget(0.25).restart();
            }

            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on("end", (event, d) => {
            if (!event.active) {
              simulation.alphaTarget(0);
            }

            d.fx = null;
            d.fy = null;
          }),
      );

      node
      .filter((d) => d.type === "stock")
      .append("rect")
      .attr("rx", 13)
      .attr("ry", 13)
      .attr("width", (d) => Math.max(62, d.label.length * 9 + (d.depth === 0 ? 30 : 24)))
      .attr("height", (d) => (d.depth === 0 ? 34 : 28))
      .attr("x", (d) => -Math.max(62, d.label.length * 9 + (d.depth === 0 ? 30 : 24)) / 2)
      .attr("y", (d) => (d.depth === 0 ? -17 : -14))
      .attr("fill", (d) => (d.depth === 0 ? palette.stockCore : palette.stockFill))
      .attr("stroke", palette.canvasStrong)
      .attr("stroke-width", (d) => (d.depth === 0 ? 2.4 : 1.2));

      node
      .filter((d) => d.type === "investor")
      .append("circle")
      .attr("r", (d) => (d.depth === 0 ? 18 : d.depth === 1 ? 14 : 11))
      .attr("fill", (d) => (d.depth === 0 ? palette.investorCore : palette.investorFill))
      .attr("stroke", palette.canvasStrong)
      .attr("stroke-width", (d) => (d.depth === 0 ? 2.2 : 1.2));

      node
      .append("text")
      .text((d) => {
        if (d.type === "stock") {
          return d.label;
        }

        return d.label.length > 18 ? `${d.label.slice(0, 16)}…` : d.label;
      })
      .attr("text-anchor", "middle")
      .attr("dy", (d) => {
        if (d.type === "stock") {
          return "0.36em";
        }

        return d.depth === 0 ? 30 : 22;
      })
      .attr("font-size", (d) => {
        if (d.type === "stock") {
          return d.depth === 0 ? "11px" : "9px";
        }

        return d.depth === 0 ? "10px" : "8px";
      })
      .attr("font-weight", (d) => (d.depth === 0 ? "700" : "600"))
      .attr("fill", (d) => (d.type === "stock" ? "#f8fafc" : palette.textMuted))
      .attr("font-family", "var(--font-sans, system-ui)")
      .attr("pointer-events", "none");

      const primaryLinkLabel = graphRoot
      .append("g")
      .selectAll("text")
      .data(payload.links.filter((item) => item.depth === 1))
      .enter()
      .append("text")
      .text((d) => `${d.percentage.toFixed(1)}%`)
      .attr("font-size", "8px")
      .attr("fill", palette.textMuted)
      .attr("text-anchor", "middle")
      .attr("font-family", "ui-monospace, SFMono-Regular, monospace")
      .attr("pointer-events", "none");

      const tooltip = d3
      .select(container)
      .append("div")
      .attr("data-ownership-graph-tooltip", "true")
      .style("position", "absolute")
      .style("display", "none")
      .style("min-width", "180px")
      .style("max-width", "240px")
      .style("padding", "10px 12px")
      .style("background", palette.tooltipBg)
      .style("border", `1px solid ${palette.tooltipBorder}`)
      .style("border-radius", "14px")
      .style("box-shadow", "0 16px 42px rgba(2, 6, 23, 0.22)")
      .style("color", palette.text)
      .style("font-size", "11px")
      .style("line-height", "1.45")
      .style("pointer-events", "none")
      .style("z-index", "30");

      node
      .on("mouseenter", function onEnter(event, datum) {
        const relations: Array<{ label: string; percentage: number; totalHoldingShares: string }> = [];

        payload.links.forEach((entry) => {
          const sourceId = typeof entry.source === "string" ? entry.source : entry.source.id;
          const targetId = typeof entry.target === "string" ? entry.target : entry.target.id;

          if (sourceId === datum.id) {
            const targetNode = payload.nodes.find((item) => item.id === targetId);
            if (targetNode) {
              relations.push({
                label: targetNode.label,
                percentage: entry.percentage,
                totalHoldingShares: entry.totalHoldingShares,
              });
            }
          }

          if (targetId === datum.id) {
            const sourceNode = payload.nodes.find((item) => item.id === sourceId);
            if (sourceNode) {
              relations.push({
                label: sourceNode.label,
                percentage: entry.percentage,
                totalHoldingShares: entry.totalHoldingShares,
              });
            }
          }
        });

        relations.sort((left, right) => right.percentage - left.percentage);

        const metaLine =
          datum.type === "stock"
            ? datum.stockName && datum.stockName !== datum.label
              ? datum.stockName
              : "Emitent"
            : `${datum.investorType ?? "Investor"}${datum.localForeignCode ? ` • ${datum.localForeignCode}` : ""}`;

        let html = `<div style="font-weight:700;font-size:12px;margin-bottom:2px">${datum.label}</div>`;
        html += `<div style="color:${palette.textMuted};margin-bottom:${relations.length ? "8px" : "0"}">${metaLine}</div>`;

        if (relations.length) {
          html += `<div style="display:grid;gap:4px">`;
          relations.slice(0, 6).forEach((relation) => {
            html += `<div style="display:flex;justify-content:space-between;gap:12px">`;
            html += `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${relation.label}</span>`;
            html += `<span style="white-space:nowrap;color:${palette.textMuted}">${relation.percentage.toFixed(2)}% • ${formatShares(relation.totalHoldingShares)}</span>`;
            html += `</div>`;
          });
          html += `</div>`;
        }

        tooltip.html(html).style("display", "block");

        const connectedNodeIds = new Set<string>([datum.id]);

        payload.links.forEach((entry) => {
          const sourceId = typeof entry.source === "string" ? entry.source : entry.source.id;
          const targetId = typeof entry.target === "string" ? entry.target : entry.target.id;

          if (sourceId === datum.id) {
            connectedNodeIds.add(targetId);
          }
          if (targetId === datum.id) {
            connectedNodeIds.add(sourceId);
          }
        });

        node.style("opacity", (candidate) => (connectedNodeIds.has(candidate.id) ? 1 : 0.12));
        link.style("opacity", (candidate) => {
          const sourceId =
            typeof candidate.source === "string" ? candidate.source : candidate.source.id;
          const targetId =
            typeof candidate.target === "string" ? candidate.target : candidate.target.id;

          return sourceId === datum.id || targetId === datum.id ? 0.9 : 0.06;
        });
      })
      .on("mousemove", function onMove(event) {
        const rect = container.getBoundingClientRect();

        tooltip
          .style("left", `${event.clientX - rect.left + 16}px`)
          .style("top", `${event.clientY - rect.top - 10}px`);
      })
      .on("mouseleave", function onLeave() {
        tooltip.style("display", "none");
        node.style("opacity", 1);
        link.style("opacity", (candidate) => (candidate.depth === 1 ? 0.72 : 0.34));
      })
      .on("click", (_event, datum) => {
        if (datum.type === "stock") {
          onSelectSymbol?.(datum.label);
          return;
        }

        onSelectInvestor?.(datum.label);
      });

      simulation.on("tick", () => {
      link
        .attr("x1", (d) => (d.source as GraphNode).x ?? 0)
        .attr("y1", (d) => (d.source as GraphNode).y ?? 0)
        .attr("x2", (d) => (d.target as GraphNode).x ?? 0)
        .attr("y2", (d) => (d.target as GraphNode).y ?? 0);

      node.attr("transform", (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);

      primaryLinkLabel
        .attr("x", (d) => (((d.source as GraphNode).x ?? 0) + ((d.target as GraphNode).x ?? 0)) / 2)
        .attr("y", (d) => (((d.source as GraphNode).y ?? 0) + ((d.target as GraphNode).y ?? 0)) / 2 - 5);
    });

      window.setTimeout(() => {
      const bounds = (graphRoot.node() as SVGGElement | null)?.getBBox();

      if (!bounds) {
        return;
      }

      const padding = 52;
      const fullWidth = bounds.width + padding * 2;
      const fullHeight = bounds.height + padding * 2;
      const scale = Math.min(width / fullWidth, height / fullHeight, 1.42);
      const translateX = width / 2 - (bounds.x + bounds.width / 2) * scale;
      const translateY = height / 2 - (bounds.y + bounds.height / 2) * scale;

      svg
        .transition()
        .duration(460)
        .call(
          zoom.transform as never,
          d3.zoomIdentity.translate(translateX, translateY).scale(scale),
        );
      }, 900);
    },
    [isFullscreen, onSelectInvestor, onSelectSymbol],
  );

  const fetchAndRender = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (symbol) {
        params.set("symbol", symbol);
      }
      if (investor) {
        params.set("investor", investor);
      }

      const response = await fetch(`/api/analysis/shareholders/network?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as GraphResponse & { error?: string };

      if (!response.ok || payload.error) {
        throw new Error(payload.error ?? "Failed to load relationship graph");
      }

      if (!payload.nodes?.length) {
        throw new Error("No ownership relationship found for current selection");
      }

      renderGraph(payload);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Failed to load relationship graph");
    } finally {
      setLoading(false);
    }
  }, [investor, renderGraph, symbol]);

  React.useEffect(() => {
    void fetchAndRender();
  }, [fetchAndRender]);

  function handleZoom(scaleBy: number) {
    if (!zoomRef.current || !svgRef.current) {
      return;
    }

    d3.select(svgRef.current)
      .transition()
      .duration(280)
      .call(zoomRef.current.scaleBy as never, scaleBy);
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative overflow-hidden rounded-[24px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]",
        className,
        isFullscreen && "fixed inset-4 z-[80] rounded-[28px] border-[color:var(--border-strong)] shadow-2xl",
      )}
      style={{ minHeight: isFullscreen ? "calc(100vh - 2rem)" : 460 }}
    >
      {isFullscreen ? (
        <div className="fixed inset-0 -z-10 bg-[color:var(--overlay)]" onClick={() => setIsFullscreen(false)} />
      ) : null}

      <div className="absolute left-4 top-4 z-10 flex items-center gap-2 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background)]/88 px-3 py-2 backdrop-blur">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#60a5fa]" />
          Emitent
        </div>
        <div className="h-3.5 w-px bg-[color:var(--border)]" />
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#34d399]" />
          Investor
        </div>
      </div>

      <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleZoom(1.25)}
          className="rounded-xl border border-[color:var(--border)] bg-[color:var(--background)]/88 p-2 text-[color:var(--muted-foreground)] transition-colors hover:text-[color:var(--foreground)]"
          title="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(0.78)}
          className="rounded-xl border border-[color:var(--border)] bg-[color:var(--background)]/88 p-2 text-[color:var(--muted-foreground)] transition-colors hover:text-[color:var(--foreground)]"
          title="Zoom out"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setIsFullscreen((current) => !current);
            window.setTimeout(() => {
              void fetchAndRender();
            }, 120);
          }}
          className="rounded-xl border border-[color:var(--border)] bg-[color:var(--background)]/88 p-2 text-[color:var(--muted-foreground)] transition-colors hover:text-[color:var(--foreground)]"
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
      </div>

      {loading ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[color:var(--background)]/72 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-sm text-[color:var(--muted-foreground)]">
            <Loader2 className="h-5 w-5 animate-spin text-[color:var(--brand-strong)]" />
            <span>Memuat relation map…</span>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center px-8 text-center">
          <div className="max-w-sm space-y-2 text-sm text-[color:var(--muted-foreground)]">
            <p className="font-semibold text-[color:var(--foreground)]">Relation map unavailable</p>
            <p>{error}</p>
          </div>
        </div>
      ) : null}

      <svg ref={svgRef} className="w-full" style={{ minHeight: isFullscreen ? "calc(100vh - 2rem)" : 460 }} />
    </div>
  );
}
