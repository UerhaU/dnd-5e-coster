import { z } from 'zod';
import { tableRequestSchema } from './tabletop.ts';

const index = z.number().int().min(0).max(11);
const coord = z.number().int().nonnegative();
export const battleCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('create'), party: tableRequestSchema }),
  z.strictObject({ type: z.literal('order'), order: z.array(index).min(2).max(12) }),
  z.strictObject({ type: z.literal('move'), x: coord, y: coord, allowReaction: z.boolean() }),
  z.strictObject({ type: z.literal('reaction'), attack: z.boolean() }),
  z.strictObject({ type: z.literal('shield'), slot: coord.max(10).nullable() }),
  z.strictObject({
    type: z.literal('use'),
    action: coord,
    target: index,
    slot: coord.max(10),
    cover: z.union([z.literal(0), z.literal(2), z.literal(5)]),
    mode: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  }),
  z.strictObject({
    type: z.enum(['pass', 'dash', 'disengage', 'dodge', 'undo', 'stand', 'release']),
  }),
]);
export const battleRequestSchema = z.strictObject({
  revision: coord,
  requestId: z.string().uuid(),
  command: battleCommandSchema,
});
export const battleResponseSchema = z.object({
  revision: coord,
  canUndo: z.boolean(),
  state: z.unknown(),
});
export type BattleCommand = z.infer<typeof battleCommandSchema>;
export type BattleRequest = z.infer<typeof battleRequestSchema>;
export type BattleResponse = z.infer<typeof battleResponseSchema>;
