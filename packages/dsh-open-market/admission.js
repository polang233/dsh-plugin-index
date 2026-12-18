// DSH 0.3 passes the authenticated peer as the third WebServer handler argument.
// Older hosts pass only req and res and require an explicit connection check.
export function requestRejection(connection, req, peer) {
  try {
    if (peer !== undefined) {
      if (peer?.principal?.kind !== 'owner') return 403;
      return peer.signal?.aborted === false ? undefined : 401;
    }
    if (typeof connection?.requestRejection !== 'function') return 503;
    const status = connection.requestRejection(req);
    if (status === undefined || status === 401) return status;
    return 403;
  } catch {
    return 503;
  }
}
