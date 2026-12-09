import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// RTL cleanup is safe even for node-environment suites (no document touched).
afterEach(() => {
  cleanup();
});
