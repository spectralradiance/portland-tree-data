import { useMemo, useState } from 'react';
import { formatInteger, speciesLabel } from '../utils';

// Searchable species filter.  Matches common or scientific names and lists
// the most-planted matches first.
export function SpeciesPicker({ species, selected, onChange }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const text = query.trim().toLowerCase();
    const rows = species.map((row, index) => ({ row, index }));
    const filtered = text
      ? rows.filter(({ row }) => row.common_name.toLowerCase().includes(text) || row.scientific_name.toLowerCase().includes(text))
      : rows;
    return filtered.slice(0, 12);
  }, [species, query]);

  if (selected >= 0) {
    const row = species[selected];
    return (
      <div className="flex items-center justify-between gap-2 rounded-box border border-base-300 bg-base-100 px-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{speciesLabel(row)}</div>
          <div className="truncate text-xs italic text-base-content/60">{row.scientific_name}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => onChange(-1)}>Clear</button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        type="search"
        className="input input-sm w-full"
        placeholder="Search species (e.g. oak, Acer)"
        value={query}
        onChange={event => { setQuery(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label="Filter by species"
      />
      {open && matches.length > 0 && (
        <ul className="menu absolute z-[1000] mt-1 max-h-72 w-full flex-nowrap overflow-y-auto rounded-box border border-base-300 bg-base-100 p-1 shadow-lg">
          {matches.map(({ row, index }) => (
            <li key={row.species_id}>
              <button type="button" className="flex justify-between gap-2" onMouseDown={() => { onChange(index); setQuery(''); }}>
                <span className="min-w-0 truncate">
                  {speciesLabel(row)} <span className="italic text-base-content/50">{row.scientific_name}</span>
                </span>
                <span className="tabular text-xs text-base-content/60">{formatInteger(row.tree_count)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
