// A successful open action acknowledges a signed-in, rendered destination,
// not merely delivery of a window request or readiness of the backend.
export function boardIsReady({ expected, route, sessionBoard, user, loggingIn, canvas }) {
  return Boolean(expected && route === expected && (!sessionBoard || sessionBoard === expected)
    && user && !loggingIn && canvas?.isConnected && canvas.getClientRects().length)
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function waitForReceipt(token, signal, {
  timeoutMs = 90000, intervalMs = 350, request = fetch, now = Date.now, pause = sleep
} = {}) {
  const end = now() + timeoutMs
  while (now() < end) {
    signal?.throwIfAborted()
    const controller = new AbortController()
    const cancel = () => controller.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(cancel, Math.min(3000, end - now()))
    try {
      const result = await request('/__dopame_window_ready?token=' + encodeURIComponent(token),
        { cache: 'no-store', signal: controller.signal })
      signal?.throwIfAborted()
      if (result.status === 204 && now() <= end) return
    } catch {
      signal?.throwIfAborted()
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
    await pause(Math.max(0, Math.min(intervalMs, end - now())))
  }
  signal?.throwIfAborted()
  throw new Error('The new window did not confirm the requested board. Check the open windows before retrying.')
}
