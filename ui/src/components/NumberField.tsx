// ported from ui/src/ds/NumberField.tsx (ProteinGraph viewer); GraphOrrery's own copy from here on.
import { useEffect, useState } from "react";

interface NumberFieldProps {
  value: number;
  onChange: (value: number) => void;
  step: number;
  ariaLabel: string;
  min?: number;
  max?: number;
}

// NumberField — a compact numeric field with transparent up / down chevrons in place of the browser's native spinner
// (hidden in styles.css). The typed text is a local draft: a valid number applies as you type, anything else reverts
// on Enter or blur. A chevron steps by `step`, rounded to the step's precision, within [min, max] when given.
const stepDecimals = (step: number): number => {
  const s = String(step), i = s.indexOf(".");
  return i < 0 ? 0 : s.length - i - 1;
};

export function NumberField({ value, onChange, step, ariaLabel, min = -Infinity, max = Infinity }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(n)) { setDraft(String(value)); return; }
    const c = Math.min(max, Math.max(min, n));
    setDraft(String(c));
    if (c !== value) onChange(c);
  };
  const bump = (dir: 1 | -1) => {
    const base = Number.isFinite(Number(draft)) ? Number(draft) : value;
    const r = Number(Math.min(max, Math.max(min, base + dir * step)).toFixed(stepDecimals(step)));
    setDraft(String(r));
    if (r !== value) onChange(r);
  };
  return (
    <span className="go-numfield">
      <input type="number" className="go-numfield-input" value={draft} step={step} aria-label={ariaLabel}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(n);
        }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
      <span className="go-numfield-steps">
        <button type="button" className="go-numfield-step" tabIndex={-1} aria-label={`${ariaLabel} up`}
          disabled={value >= max} onClick={() => bump(1)}>▴</button>
        <button type="button" className="go-numfield-step" tabIndex={-1} aria-label={`${ariaLabel} down`}
          disabled={value <= min} onClick={() => bump(-1)}>▾</button>
      </span>
    </span>
  );
}
