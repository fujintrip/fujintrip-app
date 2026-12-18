import type { MetadataRoute } from 'next';

// /api/ is blocked: supplier reviews and unique content (Viator,
// Tripadvisor) load in the browser from /api routes and must never be
// indexed by search engines (Viator "Protecting unique content",
// Tripadvisor Master Terms 3.4.3).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/'] }],
    sitemap: 'https://fujintrip.com/sitemap.xml',
  };
}
