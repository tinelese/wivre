// Canceled and unfinished requests contribute to volume only.
export function terminalSuccessRate(completed: number, failed: number): number | null {
  const settled = completed + failed;
  return settled > 0 ? (completed / settled) * 100 : null;
}
