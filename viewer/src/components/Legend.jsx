// Swatch + text-ink label rows; identity never rides on text color.
export function Legend({ items }) {
  return (
    <ul className="space-y-1">
      {items.map(item => (
        <li key={item.label} className="flex items-center gap-2 text-xs text-base-content/80">
          <span
            className="inline-block h-3 w-3 shrink-0 rounded-sm"
            style={{ background: item.color, boxShadow: item.ring ? 'inset 0 0 0 2px #191919' : undefined }}
          />
          <span className="tabular">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
