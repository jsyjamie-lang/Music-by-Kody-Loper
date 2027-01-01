export function EqualizerBars({ active }: { active: boolean }) {
  return (
    <span
      className="inline-flex items-end gap-[2px] h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      <span
        className={`w-[3px] rounded-full bg-primary origin-bottom transition-transform ${
          active ? 'h-full eq-bar-1' : 'h-1.5 opacity-60'
        }`}
      />
      <span
        className={`w-[3px] rounded-full bg-primary origin-bottom transition-transform ${
          active ? 'h-full eq-bar-2' : 'h-2.5 opacity-60'
        }`}
      />
      <span
        className={`w-[3px] rounded-full bg-primary origin-bottom transition-transform ${
          active ? 'h-full eq-bar-3' : 'h-1 opacity-60'
        }`}
      />
    </span>
  );
}
