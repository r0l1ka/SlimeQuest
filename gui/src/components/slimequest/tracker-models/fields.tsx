// Controls shared by the model page's editors (parts, battery indicator): labelled lines and number
// fields with − and +.
import { ReactNode, useEffect, useState } from 'react';
import { Typography } from '@/components/commons/Typography';
import { Button } from '@/components/commons/Button';
import { AXIS_COLORS } from './ModelViewer';

export type Axis = 0 | 1 | 2;
export const AXES: Axis[] = [0, 1, 2];
export const AXIS_NAMES = ['X', 'Y', 'Z'];

export const toMm = (metres: number) => Math.round(metres * 10000) / 10; // 0.1 mm
export const fromMm = (mm: number) => mm / 1000;
const roundTenth = (value: number) => Math.round(value * 10) / 10;

/** A labelled line of controls; all labels share one column so the controls line up. */
export function Row({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <>
      <Typography color="secondary">{label}</Typography>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
        {children}
      </div>
    </>
  );
}
export const ROWS =
  'grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3';

export function AxisLetter({ axis }: { axis: Axis }) {
  return (
    <span
      className="font-bold text-standard w-3 text-center"
      style={{ color: AXIS_COLORS[axis] }}
    >
      {AXIS_NAMES[axis]}
    </span>
  );
}

export const smallButton = '!px-2.5 !py-1.5 min-w-[34px]';

/** "X [−] [ 0 ] [+]": a number changed by steps or typed (to a tenth), with or without an axis letter. */
export function NumberField({
  axis,
  label,
  value,
  step = 1,
  min = -Infinity,
  max = Infinity,
  onChange,
}: {
  axis?: Axis;
  /** For screen readers. */
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const set = (next: number) => {
    const rounded = Math.min(Math.max(roundTenth(next), min), max);
    setText(String(rounded));
    if (rounded !== value) onChange(rounded);
  };
  const commit = (typed: string) => {
    const next = parseFloat(typed.replace(',', '.'));
    if (Number.isFinite(next)) set(next);
    else setText(String(value));
  };
  const name = axis === undefined ? label : `${label} ${AXIS_NAMES[axis]}`;
  return (
    <div className="flex items-center gap-1">
      {axis !== undefined && <AxisLetter axis={axis} />}
      <Button
        variant="tertiary"
        className={smallButton}
        aria-label={`${name} −${step}`}
        onClick={() => set(value - step)}
      >
        −
      </Button>
      <input
        className="w-14 h-[34px] px-1 rounded-md text-center text-standard text-background-10 bg-background-50 border-background-50 focus:ring-transparent focus:border-accent-background-40"
        inputMode="decimal"
        aria-label={name}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget.value)}
      />
      <Button
        variant="tertiary"
        className={smallButton}
        aria-label={`${name} +${step}`}
        onClick={() => set(value + step)}
      >
        +
      </Button>
    </div>
  );
}
