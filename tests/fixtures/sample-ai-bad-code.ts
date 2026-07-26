/**
 * Test fixture: AI-generated code with known issues.
 *
 * This file contains deliberate errors that the sanitizer should catch:
 * - Security: hardcoded secrets, SQL injection, eval
 * - TypeScript: type errors
 * - Hallucination: non-existent imports, hook violations
 * - Conventions: any types, non-null assertions
 */

// BAD: Hardcoded AWS key (should trigger no-hardcoded-aws-key)
const awsConfig = {
  accessKeyId: 'AKIA1234567890ABCDEF',
  region: 'us-east-1',
};

// BAD: Hardcoded password (should trigger no-hardcoded-password)
const dbPassword = 'superSecret123!';

// BAD: Hardcoded API key (should trigger no-hardcoded-api-key)
const apiKey = 'sk-1234567890abcdef1234567890abcdef';

// BAD: SQL injection via string concat (should trigger no-sql-string-concat)
function getUserById(id: string) {
  const query = "SELECT * FROM users WHERE id = '" + id + "'";
  // @ts-expect-error -- simulating AI-generated code
  return db.query(query);
}

// BAD: eval usage (should trigger no-eval)
function dynamicEval(code: string) {
  // eslint-disable-next-line no-eval
  return eval(code);
}

// BAD: innerHTML XSS (should trigger no-innerhtml)
function setContent(userInput: string) {
  document.getElementById('output')!.innerHTML = userInput;
}

// BAD: Missing await on async call (should trigger no-missing-await)
async function fetchData() {
  const response = fetch('https://api.example.com/data');
  // Should be: const response = await fetch(...)
  return response;
}

// BAD: any type (against strict-typescript rules)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function processData(data: any): any {
  return data;
}

// BAD: Non-null assertion (should trigger no-non-null-assertion)
function getLength(input: string | null): number {
  return input!.length; // Dangerous — could be null!
}

// BAD: Non-existent import (should trigger no-hallucinated-import)
// import { fakeThing } from 'non-existent-package-xyz'; // Commented out — would break compilation

// BAD: Hook outside component (if uncommented — would trigger no-hook-outside-component)
// function regularFunction() {
//   const [state, setState] = useState(0); // Hook in non-component!
//   return state;
// }

// BAD: Component defined inside component (if uncommented)
// function Outer() {
//   function Inner() {  // Component defined inside another!
//     return <div>Inner</div>;
//   }
//   return <Inner />;
// }
