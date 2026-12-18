import React, { useEffect, useRef } from 'react';
import Chart, { ChartConfiguration, ChartType } from 'chart.js/auto';

interface ChartCanvasProps<T extends ChartType = ChartType> {
  config: ChartConfiguration<T>;
  darkMode: boolean;
  heightClass?: string;
}

export const ChartCanvas: React.FC<ChartCanvasProps> = ({
  config,
  darkMode,
  heightClass = 'h-72',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const gridColor = darkMode ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)';
    const textColor = darkMode ? '#94A3B8' : '#64748B';

    const mergedConfig: ChartConfiguration = {
      ...config,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        ...config.options,
        plugins: {
          ...config.options?.plugins,
          tooltip: {
            backgroundColor: darkMode ? '#0E1726' : '#0B2545',
            titleColor: '#F8FAFC',
            bodyColor: '#E2E8F0',
            borderColor: 'rgba(148, 163, 184, 0.24)',
            borderWidth: 1,
            padding: 10,
            cornerRadius: 6,
            titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: 'bold' },
            bodyFont: { family: "'JetBrains Mono', monospace", size: 11 },
            ...config.options?.plugins?.tooltip,
          },
          legend: {
            ...config.options?.plugins?.legend,
            labels: {
              color: textColor,
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 7,
              boxHeight: 7,
              padding: 14,
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: 500 },
              ...config.options?.plugins?.legend?.labels,
            },
          },
        },
        scales: config.options?.scales
          ? Object.fromEntries(
              Object.entries(config.options.scales).map(([axis, scaleCfg]) => [
                axis,
                {
                  ...scaleCfg,
                  border: { display: false },
                  grid: {
                    color: gridColor,
                    tickLength: 0,
                    ...((scaleCfg as Record<string, unknown>)?.grid as object),
                  },
                  ticks: {
                    color: textColor,
                    padding: 6,
                    font: { family: "'JetBrains Mono', monospace", size: 10 },
                    ...((scaleCfg as Record<string, unknown>)?.ticks as object),
                  },
                  title: (scaleCfg as Record<string, unknown>)?.title
                    ? {
                        ...((scaleCfg as Record<string, unknown>).title as object),
                        color: textColor,
                        font: { family: "'DM Sans', sans-serif", size: 11, weight: 600 },
                      }
                    : undefined,
                },
              ])
            )
          : undefined,
      },
    };

    chartRef.current = new Chart(canvas, mergedConfig);

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [config, darkMode]);

  return (
    <div className={`relative w-full ${heightClass}`}>
      <canvas ref={canvasRef} />
    </div>
  );
};

