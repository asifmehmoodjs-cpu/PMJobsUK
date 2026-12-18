import { Helmet } from 'react-helmet-async';

interface PageMetaProps {
  title: string;
  description?: string;
  noindex?: boolean;
  canonicalPath?: string;
  ogImage?: string;
  ogType?: 'website' | 'article';
}

export function PageMeta({
  title,
  description = 'UK-only Project Management job board and free career toolkit for Project Managers, Programme Managers, PMO Analysts, and Delivery Managers.',
  noindex = false,
  canonicalPath,
  ogImage,
  ogType = 'website',
}: PageMetaProps) {
  const fullTitle = title.includes('PMJobsUK') ? title : `${title} — PMJobsUK`;
  const siteUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL) ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const canonicalUrl = canonicalPath && siteUrl ? `${siteUrl.replace(/\/+$/, '')}${canonicalPath}` : null;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <meta property="og:type" content={ogType} />
      <meta property="og:site_name" content="PMJobsUK" />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
      {ogImage && <meta property="og:image" content={ogImage} />}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      {ogImage && <meta name="twitter:image" content={ogImage} />}
      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
      {noindex && <meta name="robots" content="noindex,nofollow" />}
    </Helmet>
  );
}
