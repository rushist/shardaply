'use client';
import { useSearchParams } from 'next/navigation';
import DeliveryChallanEditor from '@/components/DeliveryChallanEditor';

export default function CreateDeliveryChallanPage() {
  const id = useSearchParams().get('edit') || undefined;
  return <DeliveryChallanEditor key={id || 'new'} challanId={id} />;
}
