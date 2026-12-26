// agy names windows "… Limit Remaining", which contradicts percentages shown as used.
export function stripPoolDirectionSuffix(windowName: string | null | undefined): string {
  return (windowName ?? '').replace(/\s*limit remaining$/i, '').trim()
}
