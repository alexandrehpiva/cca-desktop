/** Política de pastas (`policy show`, `policy set`, versão 1): quem pode usar cada pasta de trabalho. */
import { z } from "zod";
import { AccountClass } from "./status";

export const allowedSchema = z.object({
  classes: z.array(z.enum(AccountClass)),
  ids: z.array(z.string()),
});
export type Allowed = z.infer<typeof allowedSchema>;

export const folderRuleSchema = z.object({
  glob: z.string().min(1),
  allowed: allowedSchema,
  note: z.string().optional(),
});
export type FolderRule = z.infer<typeof folderRuleSchema>;

export const policySchema = z.object({
  version: z.literal(1),
  defaultAllowed: allowedSchema,
  folderRules: z.array(folderRuleSchema),
  /** Verdadeiro enquanto não há política gravada: o que se vê é a sugestão do cca. */
  isProposal: z.boolean().optional(),
});
export type Policy = z.infer<typeof policySchema>;

export const policySavedSchema = z.object({
  version: z.literal(1),
  ok: z.boolean(),
  folderRules: z.number(),
});
