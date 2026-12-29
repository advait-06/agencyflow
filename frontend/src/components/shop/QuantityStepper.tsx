import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clampQuantity, MAX_QUANTITY } from "@/lib/cartState";

/** Quantity in complete selling units. Keyboard and screen-reader friendly. */
export function QuantityStepper({
  value,
  onChange,
  label,
  max=MAX_QUANTITY,disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  max?:number;disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  function commit(raw: string) {
    const parsed = Number(raw.replace(/\D/g, ""));
    const next = Math.min(max,clampQuantity(parsed || 1));
    setDraft(String(next));
    if (next !== value) onChange(next);
  }

  return (
    <div className="inline-flex items-center overflow-hidden rounded-md border bg-white">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="rounded-none"
        aria-label={`Decrease ${label}`}
        disabled={disabled || value <= 1}
        onClick={() => onChange(clampQuantity(value - 1))}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </Button>
      <input
        aria-label={`${label} quantity`}
        inputMode="numeric"
        disabled={disabled}
        value={draft}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 3))}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(event.currentTarget.value);
        }}
        className="h-9 w-14 border-x bg-transparent text-center text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="rounded-none"
        aria-label={`Increase ${label}`}
        disabled={disabled || value >= Math.min(max,MAX_QUANTITY)}
        onClick={() => onChange(clampQuantity(value + 1))}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
