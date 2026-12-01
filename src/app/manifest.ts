import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Bold Labs OnCredit',
    short_name: 'OnCredit',
    description: 'WhatsApp B2B payment collection, promise tracking & distributor ledger.',
    start_url: '/chase-today',
    display: 'standalone',
    background_color: '#f8f7f4',
    theme_color: '#14211d',
  };
}
