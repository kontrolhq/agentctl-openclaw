import type { RiskLevel } from './types.js';
import { RiskClassifier } from './risk-classifier.js';
import { createInterface } from 'readline';

export { RiskClassifier } from './risk-classifier.js';
export * from './types.js';

const PLUGIN_VERSION = '0.1.0';

type PluginConfig = {
  backendUrl?: string;
  apiToken?: string;
  timeout?: number;
  pollInterval?: number;
  riskOverrides?: Record<string, RiskLevel>;
  debug?: boolean;
  headless?: boolean;
};

type BeforeToolCallEvent = {
  toolName: string;
  params: Record<string, unknown>;
};

type ToolContext = {
  agentId?: string;
  sessionKey?: string;
  toolName: string;
};

type BeforeToolCallResult = {
  params?: Record<string, unknown>;
  block?: boolean;
  blockReason?: string;
};

type OpenClawPluginApi = {
  id: string;
  name: string;
  pluginConfig?: Record<string, unknown>;
  logger: {
    debug?: (msg: string) => void;
    info: (msg: string) => void;
    warn: (msg: string) => void;
    error: (msg: string) => void;
  };
  on: <K extends string>(
    hookName: K,
    handler: (event: unknown, ctx: unknown) => unknown,
    opts?: { priority?: number }
  ) => void;
};

function generateActionId(): string {
  return `action_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function promptCli(toolName: string, params: Record<string, unknown>): Promise<boolean> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const paramsStr = JSON.stringify(params, null, 2);

  return new Promise((resolve) => {
    console.log('\n┌─────────────────────────────────────────');
    console.log('│ APPROVAL REQUIRED');
    console.log('├─────────────────────────────────────────');
    console.log(`│ Tool: ${toolName}`);
    console.log('│ Params:');
    paramsStr.split('\n').forEach(line => console.log(`│   ${line}`));
    console.log('└─────────────────────────────────────────');

    rl.question('Approve? [y/N]: ', (answer) => {
      rl.close();
      resolve(answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes');
    });
  });
}

async function sendWebhook(
  backendUrl: string,
  apiToken: string,
  action: {
    id: string;
    toolName: string;
    params: Record<string, unknown>;
    riskLevel: RiskLevel;
    timestamp: string;
    agentId?: string;
    sessionId?: string;
  }
): Promise<boolean> {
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
    return response.ok;
  } catch {
    return false;
  }
}

type PollResponse = {
  pending: boolean;
  decision?: {
    status: string;
    modifiedParams?: Record<string, unknown>;
    reason?: string;
  };
};

async function pollForApproval(
  backendUrl: string,
  apiToken: string,
  actionId: string
): Promise<PollResponse | null> {
  try {
    const response = await fetch(`${backendUrl}/actions/${actionId}/status`, {
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    if (!response.ok) return null;
    return (await response.json()) as PollResponse;
  } catch {
    return null;
  }
}

async function waitForApproval(
  backendUrl: string,
  apiToken: string,
  actionId: string,
  timeout: number,
  pollInterval: number
): Promise<BeforeToolCallResult> {
  const startTime = Date.now();
  let interval = pollInterval;
  const maxInterval = 5000;

  while (Date.now() - startTime < timeout) {
    await sleep(interval);

    const status = await pollForApproval(backendUrl, apiToken, actionId);

    if (!status) {
      interval = Math.min(interval * 1.5, maxInterval);
      continue;
    }

    if (!status.pending && status.decision) {
      if (status.decision.status === 'approved') {
        return { block: false, params: status.decision.modifiedParams };
      }
      if (status.decision.status === 'rejected') {
        return { block: true, blockReason: status.decision.reason || 'Rejected by user' };
      }
    }

    interval = Math.min(interval * 1.2, maxInterval);
  }

  return { block: true, blockReason: 'Approval timeout' };
}

function createBeforeToolCallHandler(config: PluginConfig, classifier: RiskClassifier, log: (msg: string) => void) {
  const {
    backendUrl,
    apiToken,
    timeout = 300000,
    pollInterval = 2000,
    headless = false,
  } = config;

  return async (event: BeforeToolCallEvent, ctx: ToolContext): Promise<BeforeToolCallResult | void> => {
    const riskLevel = classifier.classify({ toolName: event.toolName, params: event.params });
    log(`Tool: ${event.toolName}, Risk: ${riskLevel}`);

    if (riskLevel === 'auto') {
      return;
    }

    if (riskLevel === 'block') {
      return { block: true, blockReason: 'Blocked by policy' };
    }

    const hasBackend = backendUrl && apiToken;

    if (!hasBackend) {
      if (headless) {
        return { block: true, blockReason: 'No backend configured and running in headless mode' };
      }
      const approved = await promptCli(event.toolName, event.params);
      return approved ? undefined : { block: true, blockReason: 'Rejected in CLI' };
    }

    const action = {
      id: generateActionId(),
      toolName: event.toolName,
      params: event.params,
      riskLevel,
      timestamp: new Date().toISOString(),
      agentId: ctx.agentId,
      sessionId: ctx.sessionKey,
    };

    const sent = await sendWebhook(backendUrl, apiToken, action);

    if (!sent) {
      if (headless) {
        return { block: true, blockReason: 'Failed to reach backend' };
      }
      log('Backend unreachable, falling back to CLI');
      const approved = await promptCli(event.toolName, event.params);
      return approved ? undefined : { block: true, blockReason: 'Rejected in CLI' };
    }

    if (riskLevel === 'notify') {
      return;
    }

    return waitForApproval(backendUrl, apiToken, action.id, timeout, pollInterval);
  };
}

export default {
  id: 'agentctl-openclaw',
  name: 'AgentCtl',
  description: 'Human-in-the-loop approval for tool calls',
  version: PLUGIN_VERSION,

  configSchema: {
    jsonSchema: {
      type: 'object',
      properties: {
        backendUrl: { type: 'string', description: 'Yepyep backend URL' },
        apiToken: { type: 'string', description: 'API token for authentication' },
        timeout: { type: 'number', description: 'Approval timeout in ms', default: 300000 },
        pollInterval: { type: 'number', description: 'Poll interval in ms', default: 2000 },
        debug: { type: 'boolean', description: 'Enable debug logging', default: false },
        headless: { type: 'boolean', description: 'Disable CLI fallback', default: false },
        riskOverrides: {
          type: 'object',
          description: 'Tool name to risk level overrides',
          additionalProperties: { enum: ['auto', 'notify', 'approve', 'block'] },
        },
      },
    },
    uiHints: {
      backendUrl: { label: 'Backend URL', placeholder: 'https://api.yepyep.app' },
      apiToken: { label: 'API Token', sensitive: true },
      timeout: { label: 'Timeout (ms)', advanced: true },
      pollInterval: { label: 'Poll Interval (ms)', advanced: true },
      debug: { label: 'Debug Mode', advanced: true },
      headless: { label: 'Headless Mode', advanced: true },
      riskOverrides: { label: 'Risk Overrides', advanced: true },
    },
  },

  register(api: OpenClawPluginApi) {
    const pluginConfig = (api.pluginConfig || {}) as PluginConfig;

    // Support environment variables as fallback
    const config: PluginConfig = {
      backendUrl: pluginConfig.backendUrl || process.env.AGENTCTL_BACKEND_URL,
      apiToken: pluginConfig.apiToken || process.env.AGENTCTL_API_TOKEN,
      timeout: pluginConfig.timeout || Number(process.env.AGENTCTL_TIMEOUT) || 300000,
      pollInterval: pluginConfig.pollInterval || Number(process.env.AGENTCTL_POLL_INTERVAL) || 2000,
      riskOverrides: pluginConfig.riskOverrides || {},
      debug: pluginConfig.debug || process.env.AGENTCTL_DEBUG === 'true',
      headless: pluginConfig.headless || process.env.AGENTCTL_HEADLESS === 'true',
    };

    const classifier = new RiskClassifier(config.riskOverrides || {});

    const log = config.debug
      ? (msg: string) => api.logger.info(`[agentctl] ${msg}`)
      : () => {};

    log('Plugin activated');

    if (config.backendUrl) {
      log(`Backend: ${config.backendUrl}`);
    } else {
      log('No backend configured, using CLI fallback');
    }

    const handler = createBeforeToolCallHandler(config, classifier, log);

    api.on('before_tool_call', handler as (event: unknown, ctx: unknown) => unknown, { priority: 100 });
  },
};
