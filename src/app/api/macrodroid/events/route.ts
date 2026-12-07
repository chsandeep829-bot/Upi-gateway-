import { POST as reconcileNotification } from "../notification/route";

export const runtime = "nodejs";

/**
 * Android forwarder compatibility endpoint.
 * Events from the forwarder are sent through the same authenticated
 * notification intake so eligible incoming credits can reconcile orders.
 * Non-payment notifications are still safely stored without changing orders.
 */
export async function POST(request: Request) {
  return reconcileNotification(request);
}
