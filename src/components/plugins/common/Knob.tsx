import React, { useState, useRef, useCallback, useEffect } from 'react';

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  color?: string;
  size?: number;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}

export const Knob: React.FC<KnobProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  color = '#6366f1',
  size = 52,
  formatValue,
  onChange,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef<number>(0);
  const startValRef = useRef<number>(value);

  const normalized = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const angle = -135 + normalized * 270;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
      startYRef.current = e.clientY;
      startValRef.current = value;
    },
    [value]
  );

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: PointerEvent) => {
      const dy = startYRef.current - e.clientY;
      const range = max - min;
      const raw = startValRef.current + (dy / 140) * range;
      const stepped = Math.round(raw / step) * step;
      const clamped = Math.max(min, Math.min(max, Number(stepped.toFixed(4))));
      onChange(clamped);
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDragging, min, max, step, onChange]);

  const displayValue = formatValue
    ? formatValue(value)
    : `${Number.isInteger(step) ? Math.round(value) : value.toFixed(1)}${unit}`;

  const r = size * 0.38;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  const arcLen = (270 / 360) * circumference;
  const activeLen = arcLen * normalized;

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        onPointerDown={handlePointerDown}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onChange((min + max) / 2);
        }}
        style={{ width: size, height: size }}
        className="relative cursor-ns-resize flex items-center justify-center group"
        title={`${label}: ${displayValue} (Arraste verticalmente)`}
      >
        <svg width={size} height={size} className="overflow-visible">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#27272a"
            strokeWidth={3.5}
            strokeDasharray={`${arcLen} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(135 ${cx} ${cy})`}
          />
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={3.5}
            strokeDasharray={`${activeLen} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(135 ${cx} ${cy})`}
          />
        </svg>
        <div
          className="absolute rounded-full bg-zinc-900 border border-zinc-700/80 shadow-inner flex items-center justify-center"
          style={{
            width: size * 0.56,
            height: size * 0.56,
            transform: `rotate(${angle}deg)`,
          }}
        >
          <div
            className="w-0.5 rounded-full absolute top-1"
            style={{ height: size * 0.16, backgroundColor: color }}
          />
        </div>
      </div>
      <span className="text-[10px] font-medium text-zinc-400 leading-none truncate max-w-[74px]">
        {label}
      </span>
      <span className="text-[10px] font-mono font-bold text-zinc-200 leading-none">
        {displayValue}
      </span>
    </div>
  );
};
