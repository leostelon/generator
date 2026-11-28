import { z } from 'zod'

export const SortOrderSchema = z.enum(['asc', 'desc'])

export const ListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).nullish(),
  offset: z.coerce.number().int().min(0).nullish(),
})

export type SortOrder = z.infer<typeof SortOrderSchema>
export type ListQuery = z.infer<typeof ListQuerySchema>

export const ListSchema = <Schema extends z.ZodType>(
  itemSchema: Schema,
): z.ZodObject<{
  limit: z.ZodNumber
  offset: z.ZodOptional<z.ZodNullable<z.ZodNumber>>
  data: z.ZodArray<Schema>
}> => {
  return z.object({
    limit: z.number().int().min(1).max(100),
    offset: z.number().int().min(0).nullish(),
    data: z.array(itemSchema),
  })
}

export type List<Item> = z.infer<ReturnType<typeof ListSchema<z.ZodType<Item>>>>
