import { z } from 'zod';
export const tableRequestSchema = z
  .strictObject({
    heroes: z.array(z.string().min(1).max(100)).max(6),
    sample: z.boolean(),
    images: z.boolean(),
    enemies: z
      .array(
        z.strictObject({
          name: z.string().trim().min(1).max(32),
          hp: z.number().int().min(1).max(9999),
          ac: z.number().int().min(1).max(40),
          initiative: z.number().int().min(-10).max(30),
          dex: z.number().int().min(-10).max(30),
          con: z.number().int().min(-10).max(30),
          hit: z.number().int().min(-10).max(30),
          dice: z.number().int().min(1).max(20),
          sides: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
          bonus: z.number().int().min(-10).max(99),
        }),
      )
      .min(1)
      .max(6),
  })
  .refine(
    (r) =>
      new Set(r.heroes).size === r.heroes.length &&
      r.heroes.length + Number(r.sample) >= 1 &&
      r.heroes.length + Number(r.sample) <= 6,
  );
export type TableRequest = z.infer<typeof tableRequestSchema>;
export type TableExport = (request: TableRequest) => Promise<string | null>;
export const sparringPartner: TableRequest['enemies'][number] = {
  name: 'Налётчик',
  hp: 14,
  ac: 13,
  initiative: 2,
  dex: 2,
  con: 1,
  hit: 4,
  dice: 1,
  sides: 6,
  bonus: 2,
};
