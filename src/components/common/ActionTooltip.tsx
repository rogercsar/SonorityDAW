import React, { useState, useRef, useId } from 'react';

export interface ActionTooltipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom';
  children: React.ReactNode;
}

export const ActionTooltip: React.FC<ActionTooltipProps> = ({
  label,
  shortcut,
  side = 'bottom',
  children,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();

  const handleMouseEnter = () => {
    timeoutRef.current = setTimeout(() => {
      setIsVisible(true);
    }, 200);
  };

  const handleMouseLeave = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setIsVisible(false);
  };

  const handleFocus = () => {
    setIsVisible(true);
  };

  const handleBlur = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setIsVisible(false);
  };

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocusCapture={handleFocus}
      onBlurCapture={handleBlur}
    >
      {children}
      {isVisible && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`absolute left-1/2 -translate-x-1/2 z-50 px-2 py-1 bg-zinc-900/95 border border-zinc-700/80 rounded-md shadow-xl text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap pointer-events-none animate-in fade-in zoom-in-95 duration-100 ${
            side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono font-bold bg-zinc-800 text-zinc-300 border border-zinc-700 rounded shadow-xs">
              {shortcut}
            </kbd>
          )}
        </div>
      )}
    </div>
  );
};
