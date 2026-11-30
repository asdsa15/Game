export interface BatchFailure {
  id: string;
  reason: string;
}

export interface BatchResult {
  ok: number;
  fail: BatchFailure[];
}

export function batchResult(ok = 0, fail: BatchFailure[] = []): BatchResult {
  return { ok, fail };
}

export function batchNoticeText(label: string, result: BatchResult): string {
  return `${label}：成功 ${result.ok}，失败 ${result.fail.length}`;
}
