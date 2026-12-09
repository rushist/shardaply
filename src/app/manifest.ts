import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Shri Sharda Traders ERP',
    short_name: 'ST ERP',
    description: 'Sales, ledgers, and inventory for Shri Sharda Traders.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#420f48',
    icons: [
      { src: '/erp-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/erp-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
