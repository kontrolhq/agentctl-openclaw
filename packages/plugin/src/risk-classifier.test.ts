import { describe, it, expect } from 'vitest';
import { RiskClassifier } from './risk-classifier.js';
import { DEFAULT_RISK_LEVELS } from './types.js';

describe('RiskClassifier', () => {
  describe('classify', () => {
    it('returns default risk levels for known tools', () => {
      const classifier = new RiskClassifier();

      expect(classifier.classify({ toolName: 'Bash', params: {} })).toBe('approve');
      expect(classifier.classify({ toolName: 'Write', params: {} })).toBe('approve');
      expect(classifier.classify({ toolName: 'Read', params: {} })).toBe('auto');
      expect(classifier.classify({ toolName: 'WebFetch', params: {} })).toBe('notify');
    });

    it('returns default level for unknown tools', () => {
      const classifier = new RiskClassifier();
      expect(classifier.classify({ toolName: 'UnknownTool', params: {} })).toBe('approve');
    });

    it('uses custom default level for unknown tools', () => {
      const classifier = new RiskClassifier({}, 'block');
      expect(classifier.classify({ toolName: 'UnknownTool', params: {} })).toBe('block');
    });

    it('overrides take precedence over defaults', () => {
      const classifier = new RiskClassifier({ Bash: 'auto' });
      expect(classifier.classify({ toolName: 'Bash', params: {} })).toBe('auto');
    });

    it('overrides take precedence for unknown tools', () => {
      const classifier = new RiskClassifier({ CustomTool: 'notify' });
      expect(classifier.classify({ toolName: 'CustomTool', params: {} })).toBe('notify');
    });
  });

  describe('setOverride', () => {
    it('adds new override', () => {
      const classifier = new RiskClassifier();
      classifier.setOverride('Read', 'approve');
      expect(classifier.classify({ toolName: 'Read', params: {} })).toBe('approve');
    });

    it('updates existing override', () => {
      const classifier = new RiskClassifier({ Bash: 'auto' });
      classifier.setOverride('Bash', 'block');
      expect(classifier.classify({ toolName: 'Bash', params: {} })).toBe('block');
    });
  });

  describe('removeOverride', () => {
    it('removes override and falls back to default', () => {
      const classifier = new RiskClassifier({ Bash: 'auto' });
      classifier.removeOverride('Bash');
      expect(classifier.classify({ toolName: 'Bash', params: {} })).toBe('approve');
    });

    it('handles removing non-existent override', () => {
      const classifier = new RiskClassifier();
      classifier.removeOverride('NonExistent');
      expect(classifier.classify({ toolName: 'NonExistent', params: {} })).toBe('approve');
    });
  });

  describe('getOverrides', () => {
    it('returns copy of overrides', () => {
      const overrides = { Bash: 'auto' as const };
      const classifier = new RiskClassifier(overrides);
      const result = classifier.getOverrides();

      expect(result).toEqual({ Bash: 'auto' });
      expect(result).not.toBe(overrides);
    });
  });

  describe('DEFAULT_RISK_LEVELS', () => {
    it('has expected high-risk tools', () => {
      expect(DEFAULT_RISK_LEVELS['Write']).toBe('approve');
      expect(DEFAULT_RISK_LEVELS['Edit']).toBe('approve');
      expect(DEFAULT_RISK_LEVELS['Bash']).toBe('approve');
    });

    it('has expected low-risk tools', () => {
      expect(DEFAULT_RISK_LEVELS['Read']).toBe('auto');
      expect(DEFAULT_RISK_LEVELS['Glob']).toBe('auto');
      expect(DEFAULT_RISK_LEVELS['Grep']).toBe('auto');
    });

    it('has expected medium-risk tools', () => {
      expect(DEFAULT_RISK_LEVELS['WebFetch']).toBe('notify');
    });
  });
});
