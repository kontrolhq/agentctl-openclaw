/**
 * Risk level classification for tool calls
 */
export type RiskLevel = 'auto' | 'notify' | 'approve' | 'block';

/**
 * Tool call information passed to the hook
 */
export interface ToolCall {
  /** Name of the tool being invoked */
  toolName: string;
  /** Parameters passed to the tool */
  params: Record<string, unknown>;
  /** Optional tool description */
  description?: string;
}

/**
 * Hook context information
 */
export interface HookContext {
  /** Session identifier */
  sessionId?: string;
  /** Agent identifier */
  agentId?: string;
  /** Working directory */
  workingDirectory?: string;
}

/**
 * Default risk levels for common tools
 */
export const DEFAULT_RISK_LEVELS: Record<string, RiskLevel> = {
  // File operations - high risk
  Write: 'approve',
  Edit: 'approve',
  NotebookEdit: 'approve',

  // Read operations - low risk
  Read: 'auto',
  Glob: 'auto',
  Grep: 'auto',

  // Shell commands - high risk
  Bash: 'approve',

  // Web operations - medium risk
  WebFetch: 'notify',
  WebSearch: 'auto',

  // Task management - auto
  Task: 'auto',
  TaskCreate: 'auto',
  TaskUpdate: 'auto',
  TaskList: 'auto',
  TaskGet: 'auto',
};
