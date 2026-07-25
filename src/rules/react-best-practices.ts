/**
 * Rule pack: react-best-practices
 *
 * React-specific rules that catch AI-generated code patterns
 * that are syntactically valid but semantically wrong.
 */

import type { RulePack } from '../types.js';

export const reactBestPracticesRules: RulePack = {
  name: 'react-best-practices',
  label: 'React Best Practices',
  description:
    'Catches React-specific issues in AI-generated code: missing keys, hooks violations, unsafe effects, and anti-patterns.',

  rules: [
    {
      id: 'no-missing-key',
      description:
        'Detect mapped JSX elements without a `key` prop — AI frequently omits keys when generating list renders.',
      severity: 'error',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'no-hook-outside-component',
      description:
        'React hooks must be called inside component or custom hook functions — AI may place hooks in utility functions or event handlers.',
      severity: 'error',
      category: 'hallucination',
      enabled: true,
    },
    {
      id: 'no-useeffect-no-deps',
      description:
        '`useEffect` without a dependency array runs on every render — AI sometimes generates these without understanding the performance impact.',
      severity: 'warning',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'no-setstate-in-render',
      description:
        'Detect state setters called directly in the render body — causes infinite re-render loops. AI sometimes places setState outside of callbacks.',
      severity: 'error',
      category: 'hallucination',
      enabled: true,
    },
    {
      id: 'no-unstable-refs',
      description:
        'Objects/arrays created inline in dependency arrays cause unstable effect triggers — AI often does this without understanding the consequence.',
      severity: 'warning',
      category: 'convention',
      enabled: false,
    },
    {
      id: 'no-direct-dom-mutation',
      description:
        'Direct DOM manipulation in React components (`document.getElementById`, `querySelector`) — AI sometimes mixes jQuery-style DOM access with React patterns.',
      severity: 'warning',
      category: 'hallucination',
      enabled: true,
    },
    {
      id: 'no-component-def-in-component',
      description:
        'Component defined inside another component — causes remounting on every render. AI sometimes nests component definitions.',
      severity: 'error',
      category: 'convention',
      enabled: true,
    },
  ],
};
