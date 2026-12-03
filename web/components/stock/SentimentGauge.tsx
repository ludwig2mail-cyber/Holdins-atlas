"use client";
// Half-ring gauge: share of moving funds that bought. No needle, no number on the dial: the words below carry it.
import EChart from "../charts/EChart";

export default function SentimentGauge({ score, tone, label }: { score: number; tone: "buy" | "sell" | "hold"; label: string }) {
  return (
    <EChart
      className="h-[150px] w-full max-w-[260px]"
      ariaLabel={label}
      deps={[score, tone]}
      option={(c) => ({
        tooltip: { show: false },
        series: [
          {
            id: "sentiment",
            type: "gauge",
            startAngle: 180,
            endAngle: 0,
            min: 0,
            max: 1,
            radius: "160%",
            center: ["50%", "92%"],
            pointer: { show: false },
            progress: { show: true, roundCap: true, width: 12, itemStyle: { color: { buy: c.buy, sell: c.sell, hold: c.hold || c.muted }[tone] } },
            axisLine: { roundCap: true, lineStyle: { width: 12, color: [[1, c.surface3]] } },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: { show: false },
            anchor: { show: false },
            title: { show: false },
            detail: { show: false },
            data: [{ id: "share", value: score }],
          },
        ],
      })}
    />
  );
}
