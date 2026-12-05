export type SortOption = { value: string; label: string }

type SortSelectProps = {
  value: string
  options: SortOption[]
  onChange: (value: string) => void
}

export function SortSelect({ value, options, onChange }: SortSelectProps) {
  return <label className="sort-control">
    <span>Sort by</span>
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label="Sort by">
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>
}
