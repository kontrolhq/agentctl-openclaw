import type { RiskLevel } from 'agentctl-shared';
import { DEFAULT_RISK_LEVELS, type ToolCall } from './types.js';

/**
 * Classifies the risk level of a tool call
 */
export class RiskClassifier {
  private overrides: Record<string, RiskLevel>;
  private defaultLevel: RiskLevel;

  constructor(
    overrides: Record<string, RiskLevel> = {},
    defaultLevel: RiskLevel = 'approve'
  ) {
    this.overrides = overrides;
    this.defaultLevel = defaultLevel;
  }

  /**
   * Classify the risk level of a tool call
   */
  classify(toolCall: ToolCall): RiskLevel {
    const { toolName } = toolCall;

    // Check overrides first
    if (this.overrides[toolName]) {
      return this.overrides[toolName];
    }

    // Check default risk levels
    if (DEFAULT_RISK_LEVELS[toolName]) {
      return DEFAULT_RISK_LEVELS[toolName];
    }

    // Unknown tools get the default level
    return this.defaultLevel;
  }

  /**
   * Update risk level override for a tool
   */
  setOverride(toolName: string, level: RiskLevel): void {
    this.overrides[toolName] = level;
  }

  /**
   * Remove risk level override for a tool
   */
  removeOverride(toolName: string): void {
    delete this.overrides[toolName];
  }

  /**
   * Get all current overrides
   */
  getOverrides(): Record<string, RiskLevel> {
    return { ...this.overrides };
  }
}
