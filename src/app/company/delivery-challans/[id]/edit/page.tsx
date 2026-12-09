'use client';

import { useParams } from 'next/navigation';
import DeliveryChallanEditor from '@/components/DeliveryChallanEditor';

export default function EditDeliveryChallanPage() {
  const { id } = useParams<{ id: string }>();

  return <DeliveryChallanEditor key={id} challanId={id} />;
}
