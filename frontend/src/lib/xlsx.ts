import type { Worksheet } from 'exceljs'
import { api } from './api'
import type { PageResult } from './types'

type ExcelColumn<T> = {
  label: string
  width: number
  value: (row: T) => string | number | undefined
  numberFormat?: string
}

export function addGrandTotalRow<T>(
  worksheet: Worksheet,
  rows: T[],
  columns: ExcelColumn<T>[],
  grandTotal: { columnLabel: string; value: (row: T) => string | undefined },
) {
  const totalColumnIndex = columns.findIndex((column) => column.label === grandTotal.columnLabel)
  if (totalColumnIndex < 0) throw new Error('Grand total column is missing.')
  const totalCents = rows.reduce((sum, row) => {
    const amount = grandTotal.value(row)
    if (!amount || !/^\d+(?:\.\d{1,2})?$/.test(amount)) throw new Error('Invalid amount in export.')
    const [whole, fraction = ''] = amount.split('.')
    return sum + BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  }, 0n)
  const totalRow = worksheet.addRow(columns.map((_, index) =>
    index === 0 ? 'Grand total' : index === totalColumnIndex ? Number(totalCents) / 100 : '',
  ))
  totalRow.font = { bold: true }
  totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }
  totalRow.height = 26
  totalRow.getCell(totalColumnIndex + 1).numFmt = columns[totalColumnIndex].numberFormat ?? '#,##0.00'
}

export async function downloadAllPagesXlsx<T>(
  path: string,
  filename: string,
  sheetName: string,
  columns: ExcelColumn<T>[],
  grandTotal?: { columnLabel: string; value: (row: T) => string | undefined },
) {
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

  const ExcelJS = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Purchase & Price Manager'
  workbook.created = new Date()

  const worksheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.25, right: 0.25, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    },
  })

  worksheet.columns = columns.map((column, index) => ({
    key: `column${index}`,
    width: column.width,
  }))
  worksheet.addRow(columns.map((column) => column.label))
  for (const row of rows) worksheet.addRow(columns.map((column) => column.value(row) ?? ''))

  if (grandTotal) addGrandTotalRow(worksheet, rows, columns, grandTotal)

  const header = worksheet.getRow(1)
  header.height = 30
  header.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } }
  header.alignment = { vertical: 'middle', wrapText: true }
  header.eachCell((cell) => {
    cell.border = { bottom: { style: 'medium', color: { argb: 'FF64748B' } } }
  })

  for (let rowIndex = 2; rowIndex <= worksheet.rowCount; rowIndex += 1) {
    const row = worksheet.getRow(rowIndex)
    row.height = 22
    row.eachCell((cell, columnIndex) => {
      const column = columns[columnIndex - 1]
      cell.alignment = { vertical: 'middle', horizontal: column.numberFormat ? 'right' : 'left' }
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } }
      if (column.numberFormat) cell.numFmt = column.numberFormat
    })
  }

  worksheet.views = [{ state: 'frozen', ySplit: 1 }]
  worksheet.autoFilter = { from: 'A1', to: `${worksheet.getColumn(columns.length).letter}${rows.length + 1}` }
  worksheet.pageSetup.printTitlesRow = '1:1'
  if (worksheet.rowCount) worksheet.pageSetup.printArea = `A1:${worksheet.getColumn(columns.length).letter}${worksheet.rowCount}`

  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
