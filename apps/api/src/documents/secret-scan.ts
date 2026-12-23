/**
 * Looks for credentials pasted into documentation (PRD §3.3: "Do not store
 * actual passwords, API secrets, private keys or production environment files
 * in README files"). Findings report the kind and line only, never the value.
 */

export type SecretFinding = { kind: string; line: number; blocking: boolean };

type Rule = { kind: string; pattern: RegExp; blocking?: boolean; valueGroup?: number };

const RULES: Rule[] = [
  { kind: "Private key", pattern: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/, blocking: true },
  { kind: "AWS access key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { kind: "GitHub token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/ },
  { kind: "Project Hub access token", pattern: /\bcph_pat_[A-Za-z0-9_-]{20,}/ },
  { kind: "GitLab token", pattern: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
  { kind: "Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { kind: "Stripe secret key", pattern: /\b[rs]k_live_[A-Za-z0-9]{16,}\b/ },
  { kind: "LLM provider API key", pattern: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/ },
  { kind: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { kind: "JSON Web Token", pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  {
    kind: "Password in a connection string",
    pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:([^\s@/]{3,})@/i,
    valueGroup: 1,
  },
  {
    kind: "Password or secret assignment",
    pattern:
      /(?<![A-Za-z0-9])(?:password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|private[_-]?key)(?:[_-][A-Za-z0-9_-]*)?["']?\s*[:=]\s*["']?([^\s"'`,;]{8,})/i,
    valueGroup: 1,
  },
  {
    // camelCase keys such as storePassword / keyPassword in Gradle signing configs, or clientSecret / authToken.
    kind: "Password or secret assignment",
    pattern: /\b[a-z][a-zA-Z0-9]*(?:Password|Passwd|Secret|ApiKey|Token)["']?\s*[:=]\s*["']?([^\s"'`,;]{8,})/,
    valueGroup: 1,
  },
];

/** Values that are obviously examples, so documenting a variable is not flagged. */
const PLACEHOLDER = /^(?:<[^>]*>|\$\{[^}]*\}|\$[A-Z_][A-Z0-9_]*|\{\{[^}]*\}\}|\*+|x{3,}|\.{3,}|(?:your|my|example|sample|dummy|placeholder|changeme|change[-_]me|redacted|replace)[\w-]*|password\d*|secret|pass|<redacted>|null|none|undefined|true|false|process\.env\.[\w.]+|env\([^)]*\)|(?:System\.)?getenv\(.*|(?:project\.)?(?:findProperty|property)\(.*|providers\..*|\w*[pP]roperties\[.*|vault:.*|op:\/\/.*|bw:.*)$/i;

export function scanForSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((lineText, index) => {
    for (const rule of RULES) {
      const match = rule.pattern.exec(lineText);
      if (!match) continue;
      if (rule.valueGroup !== undefined) {
        const value = (match[rule.valueGroup] ?? "").replace(/["']$/, "");
        if (PLACEHOLDER.test(value)) continue;
      }
      findings.push({ kind: rule.kind, line: index + 1, blocking: rule.blocking ?? false });
    }
  });
  // One finding per kind and line is enough.
  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = `${finding.kind}:${finding.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
