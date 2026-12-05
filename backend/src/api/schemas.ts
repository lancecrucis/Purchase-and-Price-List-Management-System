import { z } from 'zod'

export const idSchema = z.string().regex(/^[1-9]\d*$/)
export const moneySchema = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/)
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).default(''),
})

export const sortSchema = z.object({
  sort_by: z.string().max(40).optional(),
  sort_direction: z.enum(['asc', 'desc']).optional(),
})

export function withPage<T>(rows: T[], page: number, pageSize: number, total: number) {
  return { data: rows, page, page_size: pageSize, total }
}
