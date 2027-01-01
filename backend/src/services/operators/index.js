import { mockAdapter } from './mock.js';
import { ussdAdapter } from './ussd.js';
import { apiAdapter } from './api.js';

const ADAPTERS = {
  mock: mockAdapter,
  ussd: ussdAdapter,
  api: apiAdapter,
};

export function getOperatorAdapter(operator) {
  const mode = operator.mode || process.env.OPERATOR_MODE || 'mock';
  return ADAPTERS[mode] || mockAdapter;
}

export { mockOutcome } from './mock.js';
