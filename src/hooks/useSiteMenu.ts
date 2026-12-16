import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../lib/supabase/client';
import type { SiteMenuItem } from '../../lib/supabase/types';

const DEFAULT_HEADER_ITEMS: SiteMenuItem[] = [
  {
    id: 'default-h-jobs',
    label: 'UK Jobs',
    page_id: null,
    url: '/jobs',
    location: 'header',
    footer_group: '',
    sort_order: 1,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/jobs',
  },
  {
    id: 'default-h-tools',
    label: 'Tools',
    page_id: null,
    url: '/tools',
    location: 'header',
    footer_group: '',
    sort_order: 2,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/tools',
  },
  {
    id: 'default-h-blog',
    label: 'Blog',
    page_id: null,
    url: '/blog',
    location: 'header',
    footer_group: '',
    sort_order: 3,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/blog',
  },
  {
    id: 'default-h-employers',
    label: 'For Employers',
    page_id: null,
    url: '/employers/register',
    location: 'header',
    footer_group: '',
    sort_order: 4,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/employers/register',
  },
];

const DEFAULT_FOOTER_ITEMS: SiteMenuItem[] = [
  {
    id: 'default-f-jobs',
    label: 'Browse UK PM Jobs',
    page_id: null,
    url: '/jobs',
    location: 'footer',
    footer_group: 'Resources',
    sort_order: 1,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/jobs',
  },
  {
    id: 'default-f-tools',
    label: 'Career Tools',
    page_id: null,
    url: '/tools',
    location: 'footer',
    footer_group: 'Resources',
    sort_order: 2,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/tools',
  },
  {
    id: 'default-f-blog',
    label: 'PM Career Blog',
    page_id: null,
    url: '/blog',
    location: 'footer',
    footer_group: 'Resources',
    sort_order: 3,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/blog',
  },
  {
    id: 'default-f-employers',
    label: 'Post a Job',
    page_id: null,
    url: '/employers/register',
    location: 'footer',
    footer_group: 'Company',
    sort_order: 1,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/employers/register',
  },
  {
    id: 'default-f-login',
    label: 'Sign in',
    page_id: null,
    url: '/login',
    location: 'footer',
    footer_group: 'Account',
    sort_order: 1,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/login',
  },
  {
    id: 'default-f-register',
    label: 'Candidate Register',
    page_id: null,
    url: '/register',
    location: 'footer',
    footer_group: 'Account',
    sort_order: 2,
    is_visible: true,
    open_in_new_tab: false,
    resolved_url: '/register',
  },
];

interface MenuRowWithPage {
  id: string;
  label: string;
  page_id: string | null;
  url: string | null;
  location: 'header' | 'footer';
  footer_group: string;
  sort_order: number;
  is_visible: boolean;
  open_in_new_tab: boolean;
  pages?: { slug: string; is_published: boolean } | null;
}

export function useSiteMenu() {
  const [headerItems, setHeaderItems] = useState<SiteMenuItem[]>(DEFAULT_HEADER_ITEMS);
  const [footerItems, setFooterItems] = useState<SiteMenuItem[]>(DEFAULT_FOOTER_ITEMS);
  const [loadedFromDb, setLoadedFromDb] = useState(false);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) return;

    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    supabase
      .from('site_menu_items')
      .select('id, label, page_id, url, location, footer_group, sort_order, is_visible, open_in_new_tab, pages(slug, is_published)')
      .eq('is_visible', true)
      .order('sort_order', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled || error || !data || data.length === 0) return;

        const rows = (data as unknown as MenuRowWithPage[])
          .filter((item) => !item.page_id || item.pages?.is_published)
          .map((item) => ({
            id: item.id,
            label: item.label,
            page_id: item.page_id,
            url: item.url,
            location: item.location,
            footer_group: item.footer_group || 'Company',
            sort_order: item.sort_order,
            is_visible: item.is_visible,
            open_in_new_tab: item.open_in_new_tab,
            resolved_url: item.page_id && item.pages?.slug ? `/p/${item.pages.slug}` : item.url || '/',
          }));

        const hdr = rows.filter((r) => r.location === 'header');
        const ftr = rows.filter((r) => r.location === 'footer');

        if (hdr.length > 0) setHeaderItems(hdr);
        if (ftr.length > 0) setFooterItems(ftr);
        setLoadedFromDb(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const footerGroups = footerItems.reduce<Record<string, SiteMenuItem[]>>((acc, item) => {
    const group = item.footer_group || 'Company';
    if (!acc[group]) acc[group] = [];
    acc[group].push(item);
    return acc;
  }, {});

  return { headerItems, footerItems, footerGroups, loadedFromDb };
}
