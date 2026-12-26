// Codex tokens often omit workspace_name; the saved workspace label then names the token's plan.
const PLAN_WORKSPACE_LABELS = new Map([
  ['free', 'Personal (Free)'],
  ['go', 'Personal (Go)'],
  ['plus', 'Personal (Plus)'],
  ['pro', 'Personal (Pro)'],
  ['team', 'Team'],
  ['business', 'Business'],
  ['enterprise', 'Enterprise'],
  ['edu', 'Education']
])

export function codexPlanWorkspaceLabel(planType: string | null | undefined): string | null {
  return (planType && PLAN_WORKSPACE_LABELS.get(planType.toLowerCase())) || null
}
