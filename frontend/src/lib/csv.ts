import { api } from './api'
import type { PageResult } from './types'

export async function downloadAllPages<T>(path: string, filename: string, columns: Array<{ label: string; value: (row: T) => string | number | undefined }>) {
  const params = new URLSearchParams(path.includes('?') ? path.slice(path.indexOf('?') + 1) : '')
  params.set('page', '1')
  params.set('page_size', '100')
  const base = path.split('?')[0]
  const first = await api<PageResult<T>>(`${base}?${params}`)
  const rows = [...first.data]
  for (let page = 2; page <= Math.ceil(first.total / first.page_size); page += 1) {
    params.set('page', String(page))
    const next = await api<PageResult<T>>(`${base}?${params}`)
    rows.push(...next.data)
  }
  const escape = (value: string | number | undefined) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const csv = [columns.map((column) => escape(column.label)).join(','), ...rows.map((row) => columns.map((column) => escape(column.value(row))).join(','))].join('\r\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
