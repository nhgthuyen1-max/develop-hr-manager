import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { toHaveNoViolations } from 'jest-axe';
import { afterEach, beforeEach, expect } from 'vitest';

// Trạng thái thu/bung phân hệ sidebar (`hr.nav.collapsed`) và các sở thích khác sống qua test trong cùng tệp jsdom.
beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

expect.extend(toHaveNoViolations);
