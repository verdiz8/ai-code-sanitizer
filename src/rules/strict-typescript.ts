/**
 * Rule pack: strict-typescript
 *
 * Opinionated TypeScript best-practice rules. Enforces strict typing,
 * bans `any`, and catches common footguns in AI-generated TS code.
 */

import type { RulePack } from '../types.js';

export const strictTypeScriptRules: RulePack = {
  name: 'strict-typescript',
  label: 'Strict TypeScript',
  description:
    'Enforces strict TypeScript best practices: no `any`, explicit return types, proper null handling, and banned type assertions.',

  rules: [
    {
      id: 'no-any-type',
      description: 'Ban the `any` type — it defeats the purpose of TypeScript.',
      severity: 'warning',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'no-non-null-assertion',
      description:
        'Ban non-null assertions (`!`) — they suppress type checking and can hide real nullability bugs that AI code frequently misses.',
      severity: 'error',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'no-as-unknown-as',
      description:
        'Ban `as unknown as X` double-casts — a common AI code smell for forcing incompatible types.',
      severity: 'warning',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'no-ts-ignore',
      description:
        'Ban `@ts-ignore` and `@ts-expect-error` — AI-generated code often uses these to paper over real type errors.',
      severity: 'warning',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'require-catch-typing',
      description:
        'Catch clauses must type the error as `unknown` (not `any` or untyped) — AI frequently generates bare `catch (e)` blocks.',
      severity: 'warning',
      category: 'convention',
      enabled: true,
    },
    {
      id: 'no-type-assertion-object',
      description:
        'Ban `{} as Type` and `[] as Type[]` — type assertions on object/array literals hide missing properties. Use typed variables instead.',
      severity: 'warning',
      category: 'convention',
      enabled: false,
    },
    {
      id: 'prefer-optional-chain',
      description:
        'Prefer optional chaining (`?.`) over `&&` chains — AI often generates verbose null-check chains.',
      severity: 'info',
      category: 'convention',
      enabled: false,
    },
  ],
};
