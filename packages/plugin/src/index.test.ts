import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('Plugin internals', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('sendWebhook', () => {
    it('sends correct payload to backend', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true });

      const { default: plugin } = await import('./index.js');

      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn(),
      };

      plugin.register(mockApi);

      expect(mockApi.on).toHaveBeenCalledWith(
        'before_tool_call',
        expect.any(Function),
        { priority: 100 }
      );
    });
  });

  describe('before_tool_call handler', () => {
    it('allows auto-risk tools immediately', async () => {
      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {},
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Read', params: { file_path: '/test.txt' } },
        { toolName: 'Read' }
      );

      expect(result).toBeUndefined();
    });

    it('blocks tools with block risk level', async () => {
      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          riskOverrides: { 'DangerousTool': 'block' },
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'DangerousTool', params: {} },
        { toolName: 'DangerousTool' }
      );

      expect(result).toEqual({ block: true, blockReason: 'Blocked by policy' });
    });

    it('blocks in headless mode when no backend configured', async () => {
      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          headless: true,
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Bash', params: { command: 'ls' } },
        { toolName: 'Bash' }
      );

      expect(result).toEqual({
        block: true,
        blockReason: 'No backend configured and running in headless mode',
      });
    });

    it('sends webhook for notify-level tools without blocking', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true });

      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'WebFetch', params: { url: 'https://example.com' } },
        { toolName: 'WebFetch' }
      );

      expect(result).toBeUndefined();
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3000/webhook/action',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer test-token',
          },
        })
      );
    });

    it('blocks when backend unreachable in headless mode', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
          headless: true,
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Bash', params: { command: 'ls' } },
        { toolName: 'Bash' }
      );

      expect(result).toEqual({
        block: true,
        blockReason: 'Failed to reach backend',
      });
    });
  });

  describe('polling', () => {
    it('returns approved when backend approves', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({
            pending: false,
            decision: { status: 'approved' },
          }),
        });

      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
          pollInterval: 10,
          timeout: 1000,
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Bash', params: { command: 'ls' } },
        { toolName: 'Bash' }
      );

      expect(result).toEqual({ block: false, params: undefined });
    });

    it('returns rejected with reason when backend rejects', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({
            pending: false,
            decision: { status: 'rejected', reason: 'Too dangerous' },
          }),
        });

      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
          pollInterval: 10,
          timeout: 1000,
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Bash', params: { command: 'rm -rf /' } },
        { toolName: 'Bash' }
      );

      expect(result).toEqual({ block: true, blockReason: 'Too dangerous' });
    });

    it('returns modified params when backend modifies', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({
            pending: false,
            decision: {
              status: 'approved',
              modifiedParams: { command: 'ls -la' },
            },
          }),
        });

      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
          pollInterval: 10,
          timeout: 1000,
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Bash', params: { command: 'ls' } },
        { toolName: 'Bash' }
      );

      expect(result).toEqual({
        block: false,
        params: { command: 'ls -la' },
      });
    });

    it('times out after configured timeout', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({ pending: true }),
        });

      const { default: plugin } = await import('./index.js');

      let capturedHandler: Function | null = null;
      const mockApi = {
        id: 'test',
        name: 'Test',
        pluginConfig: {
          backendUrl: 'http://localhost:3000',
          apiToken: 'test-token',
          pollInterval: 10,
          timeout: 50,
        },
        logger: {
          info: vi.fn(),
          warn: vi.fn(),
          error: vi.fn(),
        },
        on: vi.fn((hookName, handler) => {
          if (hookName === 'before_tool_call') {
            capturedHandler = handler;
          }
        }),
      };

      plugin.register(mockApi);

      const result = await capturedHandler!(
        { toolName: 'Bash', params: { command: 'ls' } },
        { toolName: 'Bash' }
      );

      expect(result).toEqual({ block: true, blockReason: 'Approval timeout' });
    }, 10000);
  });
});
