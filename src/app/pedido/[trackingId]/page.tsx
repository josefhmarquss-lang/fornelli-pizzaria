import { notFound } from 'next/navigation';
import { getOrderByTrackingToken } from '@/lib/orders';
import OrderTracker from './OrderTracker';

export const dynamic = 'force-dynamic';

export default async function OrderTrackingPage({ params }: { params: { trackingId: string } }) {
  const order = await getOrderByTrackingToken(params.trackingId);
  if (!order) notFound();

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 py-10">
      <OrderTracker trackingId={params.trackingId} initialOrder={order} />
    </div>
  );
}
