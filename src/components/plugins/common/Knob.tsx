import React, { useState, useRef, useEffect } from 'react';

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  color?: string;
  size?: number;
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
  size = 56,
  onChange,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);

  // Normalize value to 0..1
  const normalized = Math.max(0, Math.min(1, (value - min) / (max - min)));
  
  // Angle: -135deg (min) to +135deg (max) -> 270 deg total range
  const angle = -135 + normalized * 270;

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    startYRef.current = e.clientY;
    startValRef.current = value;
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaY = startYRef.current - e.clientY;
      const range = max - min;
      const sensitivity = 0.005; // pixels to value factor
      let newVal = startValRef.current + deltaY * range * sensitivity;
      newVal = Math.max(min, Math.min(max, newVal));

      if (step) {
        newVal = Math.round(newVal / step) * step;
      }
      onChange(Number(newVal.toFixed(2)));
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, min, max, step, onChange]);

  // SVG Arc calculation
  const radius = (size - 10) / 2;
  const strokeWidth = 3;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  // 270 deg of arc = 0.75 of circumference
  const arcLength = circumference * 0.75;
  const strokeDashoffset = arcLength * (1 - normalized);

  return (
    <div className="flex flex-col items-center select-none group">
      <div 
        className="relative cursor-ns-resize flex items-center justify-center"
        style={{ width: size, height: size }}
        onMouseDown={handleMouseDown}
      >
        <svg width={size} height={size} className="transform -rotate-225">
          {/* Background Track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="#262626"
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          {/* Active Value Track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            style={{ transition: isDragging ? 'none' : 'stroke-dashoffset 75ms' }}
          />
        </svg>

        {/* Knob Body */}
        <div 
          className="absolute rounded-full bg-gradient-to-b from-neutral-800 to-neutral-900 border border-neutral-700/80 shadow-inner flex items-center justify-center"
          style={{ 
            width: size - 16, 
            height: size - 16,
            boxShadow: isDragging ? `0 0 10px ${color}40` : 'inset 0 1px 2px rgba(255,255,255,0.1)'
          }}
        >
          {/* Indicator Dot/Line */}
          <div 
            className="w-full h-full relative"
            style={{ transform: `rotate(${angle}deg)` }}
          >
            <div 
              className="w-1 h-2 rounded-full absolute left-1/2 -translate-x-1/2 top-1"
              style={{ backgroundColor: color }}
            />
          </div>
        </div>
      </div>

      {/* Label and Value */}
      <span className="text-[11px] font-medium text-neutral-400 mt-1 uppercase tracking-wider">{label}</span>
      <span className="text-[10px] font-mono text-neutral-200 mt-0.5">
        {value}
        <span className="text-neutral-500 ml-0.5">{unit}</span>
      </span>
    </div>
  );
};
