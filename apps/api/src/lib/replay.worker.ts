import { parentPort, workerData } from 'node:worker_threads';
import { HttpError } from './errors.ts';
import {
  replayRun,
  type ReplayWorkerRequest,
  type ReplayWorkerResponse,
  type SerializedReplayError,
} from './replay.ts';

function serializeError(err: unknown): SerializedReplayError {
  if (err instanceof HttpError) {
    let details: unknown;
    try {
      details = structuredClone(err.details);
    } catch {
      details = undefined;
    }
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      details,
    };
  }
  return {
    status: 503,
    code: 'REPLAY_WORKER_ERROR',
    message: '结局重放线程发生未知错误',
  };
}

if (!parentPort) throw new Error('replay.worker 必须由 worker_threads 启动');

try {
  const { input, content, contentVersion } = workerData as ReplayWorkerRequest;
  const result = replayRun(input, { content, contentVersion, validateEach: false });
  const response: ReplayWorkerResponse = { ok: true, result };
  parentPort.postMessage(response);
} catch (err) {
  const response: ReplayWorkerResponse = { ok: false, error: serializeError(err) };
  parentPort.postMessage(response);
} finally {
  parentPort.close();
}
