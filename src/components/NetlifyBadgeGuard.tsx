'use client';

import { useEffect } from 'react';
import { removeNetlifyBadge } from '@/lib/netlifyBadge';

export function NetlifyBadgeGuard() {
  useEffect(removeNetlifyBadge, []);
  return null;
}
