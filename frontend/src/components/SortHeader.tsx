type SortHeaderProps = {
  label: string
  field: string
  sortBy: string
  direction: 'asc' | 'desc'
  onSort: (field: string) => void
  align?: 'left' | 'right'
}

export function SortHeader({ label, field, sortBy, direction, onSort, align = 'left' }: SortHeaderProps) {
  const active = sortBy === field
  return <th className={align === 'right' ? 'numeric-cell' : undefined} aria-sort={active ? direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
    <button className="sort-button" type="button" onClick={() => onSort(field)}>{label}<span aria-hidden="true">{active ? direction === 'asc' ? ' ↑' : ' ↓' : ' ↕'}</span></button>
  </th>
}
