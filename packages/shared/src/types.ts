/**
 * Risk level classification for tool calls
 * - auto: Execute immediately without approval
 * - notify: Execute and notify user (non-blocking)
 * - approve: Block and wait for user approval
 * - block: Always block, never execute
 */
export type RiskLevel = 'auto' | 'notify' | 'approve' | 'block';

/**
 * Status of an approval request
 */
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'timeout';

/**
 * Action request sent from plugin to backend
 */
export interface ActionRequest {
  /** Unique identifier for this action */
  id: string;
  /** Name of the tool being called */
  toolName: string;
  /** Parameters passed to the tool */
  params: Record<string, unknown>;
  /** Classified risk level */
  riskLevel: RiskLevel;
  /** ISO timestamp when action was created */
  timestamp: string;
  /** Optional agent identifier */
  agentId?: string;
  /** Optional session identifier */
  sessionId?: string;
  /** Optional context about the action */
  context?: string;
}

/**
 * Approval decision sent from backend to plugin
 */
export interface ApprovalDecision {
  /** ID of the action this decision is for */
  actionId: string;
  /** The decision status */
  status: ApprovalStatus;
  /** ISO timestamp when decision was made */
  decidedAt?: string;
  /** Identifier of who made the decision */
  decidedBy?: string;
  /** Modified parameters if user edited them */
  modifiedParams?: Record<string, unknown>;
  /** Optional reason for rejection */
  reason?: string;
}

/**
 * Plugin configuration options
 */
export interface PluginConfig {
  /** Backend server URL */
  backendUrl: string;
  /** API token for authentication */
  apiToken: string;
  /** Timeout for approval requests in ms (default: 300000 = 5min) */
  defaultTimeout?: number;
  /** Polling interval in ms (default: 2000) */
  pollInterval?: number;
  /** Custom risk level overrides by tool name */
  riskOverrides?: Record<string, RiskLevel>;
  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Result of a tool call hook
 */
export interface HookResult {
  /** Whether to block the tool call */
  block: boolean;
  /** Reason for blocking (if blocked) */
  blockReason?: string;
  /** Modified parameters to use instead */
  modifiedParams?: Record<string, unknown>;
}

/**
 * Webhook payload sent to backend
 */
export interface WebhookPayload {
  /** The action request */
  action: ActionRequest;
  /** Plugin version */
  pluginVersion: string;
}

/**
 * Status response from backend
 */
export interface StatusResponse {
  /** The approval decision */
  decision?: ApprovalDecision;
  /** Whether the action is still pending */
  pending: boolean;
}
