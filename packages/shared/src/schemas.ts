import { z } from 'zod';

/**
 * Risk level validation schema
 */
export const RiskLevelSchema = z.enum(['auto', 'notify', 'approve', 'block']);

/**
 * Approval status validation schema
 */
export const ApprovalStatusSchema = z.enum(['pending', 'approved', 'rejected', 'timeout']);

/**
 * Action request validation schema
 */
export const ActionRequestSchema = z.object({
  id: z.string().min(1),
  toolName: z.string().min(1),
  params: z.record(z.unknown()),
  riskLevel: RiskLevelSchema,
  timestamp: z.string().datetime(),
  agentId: z.string().optional(),
  sessionId: z.string().optional(),
  context: z.string().optional(),
});

/**
 * Approval decision validation schema
 */
export const ApprovalDecisionSchema = z.object({
  actionId: z.string().min(1),
  status: ApprovalStatusSchema,
  decidedAt: z.string().datetime().optional(),
  decidedBy: z.string().optional(),
  modifiedParams: z.record(z.unknown()).optional(),
  reason: z.string().optional(),
});

/**
 * Plugin config validation schema
 */
export const PluginConfigSchema = z.object({
  backendUrl: z.string().url(),
  apiToken: z.string().min(1),
  defaultTimeout: z.number().positive().optional().default(300000),
  pollInterval: z.number().positive().optional().default(2000),
  riskOverrides: z.record(RiskLevelSchema).optional(),
  debug: z.boolean().optional().default(false),
});

/**
 * Hook result validation schema
 */
export const HookResultSchema = z.object({
  block: z.boolean(),
  blockReason: z.string().optional(),
  modifiedParams: z.record(z.unknown()).optional(),
});

/**
 * Webhook payload validation schema
 */
export const WebhookPayloadSchema = z.object({
  action: ActionRequestSchema,
  pluginVersion: z.string(),
});

/**
 * Status response validation schema
 */
export const StatusResponseSchema = z.object({
  decision: ApprovalDecisionSchema.optional(),
  pending: z.boolean(),
});

// Type inference helpers
export type RiskLevelInput = z.input<typeof RiskLevelSchema>;
export type ApprovalStatusInput = z.input<typeof ApprovalStatusSchema>;
export type ActionRequestInput = z.input<typeof ActionRequestSchema>;
export type ApprovalDecisionInput = z.input<typeof ApprovalDecisionSchema>;
export type PluginConfigInput = z.input<typeof PluginConfigSchema>;
