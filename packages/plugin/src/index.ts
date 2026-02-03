import type { PluginConfig, HookResult, ActionRequest, StatusResponse } from 'agentctl-shared';
import { PluginConfigSchema } from 'agentctl-shared';
import { RiskClassifier } from './risk-classifier.js';
import type { ToolCall, HookContext } from './types.js';

export { RiskClassifier } from './risk-classifier.js';
export * from './types.js';

const PLUGIN_VERSION = '0.1.0';

/**
 * Generate a unique action ID
 */
function generateActionId(): string {
  return `action_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Sleep for a given number of milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Create the plugin instance
 */
export function createPlugin(config: PluginConfig) {
  // Validate and apply defaults
  const validatedConfig = PluginConfigSchema.parse(config);
  const {
    backendUrl,
    apiToken,
    defaultTimeout = 300000,
    pollInterval = 2000,
    riskOverrides = {},
    debug = false,
  } = validatedConfig;

  const classifier = new RiskClassifier(riskOverrides);

  function log(...args: unknown[]) {
    if (debug) {
      console.log('[plugin]', ...args);
    }
  }

  /**
   * Send webhook to backend
   */
  async function sendWebhook(action: ActionRequest): Promise<boolean> {
    try {
      const response = await fetch(`${backendUrl}/webhook/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({
          action,
          pluginVersion: PLUGIN_VERSION,
        }),
      });

      if (!response.ok) {
        log('Webhook failed:', response.status, await response.text());
        return false;
      }

      return true;
    } catch (error) {
      log('Webhook error:', error);
      return false;
    }
  }

  /**
   * Poll backend for approval status
   */
  async function pollForApproval(actionId: string): Promise<StatusResponse | null> {
    try {
      const response = await fetch(`${backendUrl}/actions/${actionId}/status`, {
        headers: {
          Authorization: `Bearer ${apiToken}`,
        },
      });

      if (!response.ok) {
        log('Poll failed:', response.status);
        return null;
      }

      return (await response.json()) as StatusResponse;
    } catch (error) {
      log('Poll error:', error);
      return null;
    }
  }

  /**
   * Wait for approval with polling and timeout
   */
  async function waitForApproval(actionId: string): Promise<HookResult> {
    const startTime = Date.now();
    let currentInterval = pollInterval;
    const maxInterval = 5000; // Cap at 5 seconds

    while (Date.now() - startTime < defaultTimeout) {
      await sleep(currentInterval);

      const status = await pollForApproval(actionId);

      if (!status) {
        // Network error, continue polling
        currentInterval = Math.min(currentInterval * 1.5, maxInterval);
        continue;
      }

      if (!status.pending && status.decision) {
        const { decision } = status;

        if (decision.status === 'approved') {
          return {
            block: false,
            modifiedParams: decision.modifiedParams,
          };
        }

        if (decision.status === 'rejected') {
          return {
            block: true,
            blockReason: decision.reason || 'Action rejected by user',
          };
        }
      }

      // Exponential backoff with cap
      currentInterval = Math.min(currentInterval * 1.2, maxInterval);
    }

    // Timeout reached
    return {
      block: true,
      blockReason: 'Approval timeout - no response received',
    };
  }

  /**
   * Handle a tool call before execution
   */
  async function beforeToolCall(
    toolCall: ToolCall,
    context?: HookContext
  ): Promise<HookResult> {
    const riskLevel = classifier.classify(toolCall);
    log(`Tool: ${toolCall.toolName}, Risk: ${riskLevel}`);

    // Auto-approve low-risk actions
    if (riskLevel === 'auto') {
      return { block: false };
    }

    // Always block high-risk actions
    if (riskLevel === 'block') {
      return {
        block: true,
        blockReason: 'This action is blocked by policy',
      };
    }

    // Create action request
    const action: ActionRequest = {
      id: generateActionId(),
      toolName: toolCall.toolName,
      params: toolCall.params,
      riskLevel,
      timestamp: new Date().toISOString(),
      agentId: context?.agentId,
      sessionId: context?.sessionId,
    };

    // Send webhook
    const webhookSent = await sendWebhook(action);

    if (!webhookSent) {
      // If webhook fails, fail safe by blocking
      return {
        block: true,
        blockReason: 'Failed to send approval request to backend',
      };
    }

    // For notify level, don't block
    if (riskLevel === 'notify') {
      return { block: false };
    }

    // For approve level, wait for decision
    return waitForApproval(action.id);
  }

  return {
    name: 'approval-plugin',
    version: PLUGIN_VERSION,

    /**
     * Register hook with OpenClaw
     */
    hooks: {
      before_tool_call: beforeToolCall,
    },

    /**
     * Get the risk classifier for custom configuration
     */
    getClassifier: () => classifier,

    /**
     * Manually trigger approval flow (for testing)
     */
    requestApproval: beforeToolCall,
  };
}

// Default export for convenience
export default createPlugin;
