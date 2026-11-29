import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fill 'Er Up",
    short_name: "Fill 'Er Up",
    description: 'Fuel economy and maintenance tracker',
    start_url: '/',
    display: 'standalone',
    background_color: '#0c0c0f',
    theme_color: '#0c0c0f',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Artwork sits inside the 80% safe zone, so the same file works as a maskable icon
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
