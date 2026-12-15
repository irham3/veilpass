/**
 * Runs tasks one at a time. At most `maxQueued` tasks run or wait; the next caller gets `verifier_busy`.
 * A caller whose task takes longer than `timeoutMs` gets `verifier_timeout`, but the task keeps its slot
 * and blocks the queue until it settles, so slow tasks can never pile up beyond the cap.
 */
export function createVerifyQueue({ maxQueued, timeoutMs }) {
  if (!Number.isSafeInteger(maxQueued) || maxQueued < 1) throw new RangeError("maxQueued must be a positive whole number");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new RangeError("timeoutMs must be a positive whole number");
  let queue = Promise.resolve();
  let held = 0;
  return function enqueue(task) {
    if (held >= maxQueued) return Promise.reject(new Error("verifier_busy"));
    held += 1;
    const started = queue.then(() => {
      const work = Promise.resolve().then(task);
      const settled = work.then(() => undefined, () => undefined).finally(() => { held -= 1; });
      return { work, settled };
    });
    queue = started.then(({ settled }) => settled);
    return started.then(({ work }) => withTimeout(work, timeoutMs));
  };
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("verifier_timeout")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
