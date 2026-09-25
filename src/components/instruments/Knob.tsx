import React, { useRef, useCallback, useEffect, useState } from 'react';

interface KnobProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  unit?: string;
  size?: number;
  color?: string;
  isLogScale?: boolean;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function toNorm(value: number, min: number, max: number, isLog: boolean): number {
  if (isLog) {
    const logMin = Math.log(Math.max(1e-6, min));
    const logMax = Math.log(Math.max(1e-6, max));
    return (Math.log(Math.max(1e-6, value)) - logMin) / (logMax - logMin);
  }
  return (value - min) / (max - min);
}

function fromNorm(norm: number, min: number, max: number, isLog: boolean): number {
  if (isLog) {
    const logMin = Math.log(Math.max(1e-6, min));
    const logMax = Math.log(Math.max(1e-6, max));
    return Math.exp(logMin + norm * (logMax - logMin));
  }
  return min + norm * (max - min);
}

function formatValue(value: number, unit?: string, step?: number): string {
  const decimals = step && step < 1 ? (step.toString().split('.')[1]?.length || 0) : 0;
  const formatted = value >= 1000
    ? `${(value / 1000).toFixed(1)}k`
    : value.toFixed(Math.min(2, decimals));
  return unit ? `${formatted}${unit}` : formatted;
}

export function Knob({
  value,
  min,
  max,
  step = 0.01,
  label,
  unit,
  size = 44,
  color = '#6366f1',
  isLogScale = false,
  onChange,
  onChangeEnd,
}: KnobProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const dragStartY = useRef(0);
  const dragStartValue = useRef(value);
  const containerRef = useRef<HTMLDivElement>(null);

  const norm = toNorm(value, min, max, isLogScale);
  // Knob goes from -135° (min) to +135° (max)
  const angle = -135 + norm * 270;

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStartY.current = e.clientY;
    dragStartValue.current = value;
  }, [value]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging) return;
    const delta = dragStartY.current - e.clientY; // drag up = increase
    const sensitivity = e.shiftKey ? 0.001 : 0.004;
    const normDelta = delta * sensitivity;
    const newNorm = clamp(toNorm(dragStartValue.current, min, max, isLogScale) + normDelta, 0, 1);
    let newValue = fromNorm(newNorm, min, max, isLogScale);
    // Snap to step
    newValue = Math.round(newValue / step) * step;
    newValue = clamp(newValue, min, max);
    onChange(newValue);
  }, [isDragging, min, max, step, isLogScale, onChange]);

  const handleMouseUp = useCallback((e: MouseEvent) => {
    if (!isDragging) return;
    setIsDragging(false);
    onChangeEnd?.(value);
  }, [isDragging, value, onChangeEnd]);

  // Double-click to reset to default
  const handleDoubleClick = useCallback(() => {
    // nothing by default — parent controls reset
  }, []);

  // Scroll wheel fine-tune
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const direction = e.deltaY < 0 ? 1 : -1;
    const stepMultiplier = e.shiftKey ? 0.1 : 1;
    const newValue = clamp(value + direction * step * stepMultiplier, min, max);
    onChange(newValue);
    onChangeEnd?.(newValue);
  }, [value, min, max, step, onChange, onChangeEnd]);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  const radius = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  const trackStart = -135;
  const trackEnd = 135;

  function polarToXY(deg: number, r: number) {
    const rad = (deg - 90) * (Math.PI / 180);
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function describeArc(startDeg: number, endDeg: number, r: number) {
    const s = polarToXY(startDeg, r);
    const e = polarToXY(endDeg, r);
    const large = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
  }

  const indicatorEnd = polarToXY(angle, radius - 2);

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center gap-0.5 select-none"
      style={{ width: size + 16 }}
    >
      <div
        className={`relative cursor-ns-resize transition-transform ${isDragging ? 'scale-110' : isHovered ? 'scale-105' : ''}`}
        style={{ width: size, height: size }}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <svg width={size} height={size} className="overflow-visible">
          {/* Outer glow ring when dragging */}
          {isDragging && (
            <circle cx={cx} cy={cy} r={radius + 3} fill="none" stroke={color} strokeWidth={1} strokeOpacity={0.3} />
          )}
          {/* Track background */}
          <path
            d={describeArc(trackStart, trackEnd, radius)}
            fill="none"
            stroke="#27272a"
            strokeWidth={3}
            strokeLinecap="round"
          />
          {/* Active arc */}
          {norm > 0 && (
            <path
              d={describeArc(trackStart, angle, radius)}
              fill="none"
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
              style={{ filter: isDragging ? `drop-shadow(0 0 4px ${color})` : undefined }}
            />
          )}
          {/* Knob body */}
          <circle
            cx={cx}
            cy={cy}
            r={radius - 5}
            fill={isDragging ? '#3f3f46' : '#27272a'}
            stroke={isDragging ? color : '#3f3f46'}
            strokeWidth={1.5}
          />
          {/* Center indicator dot trail */}
          <line
            x1={cx}
            y1={cy}
            x2={indicatorEnd.x}
            y2={indicatorEnd.y}
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <circle cx={indicatorEnd.x} cy={indicatorEnd.y} r={1.5} fill={color} />
        </svg>

        {/* Value tooltip on hover/drag */}
        {(isHovered || isDragging) && (
          <div
            className="absolute -top-7 left-1/2 -translate-x-1/2 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[9px] font-mono text-white whitespace-nowrap z-50 pointer-events-none shadow-lg"
          >
            {formatValue(value, unit, step)}
          </div>
        )}
      </div>

      <span className="text-[9px] font-semibold text-zinc-400 text-center leading-tight truncate" style={{ maxWidth: size + 12 }}>
        {label}
      </span>
    </div>
  );
}
