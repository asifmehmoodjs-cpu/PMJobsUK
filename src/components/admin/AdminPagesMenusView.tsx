import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { MarkdownEditor } from '../cms/MarkdownEditor';
import { MediaPickerModal } from '../cms/MediaPickerModal';
import { getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { CmsPageRecord, SiteMenuItem, ToolRegistryItem } from '../../../lib/supabase/types';

const RESERVED_SLUGS = new Set([
  'admin',
  'dashboard',
  'employer',
  'employers',
  'jobs',
  'blog',
  'tools',
  'login',
  'register',
  'api',
  'onboarding',
  'forgot-password',
  'reset-password',
  'p',
  'rss.xml',
]);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

interface MenuItemWithJoin extends SiteMenuItem {
  pages?: { id: string; title: string; slug: string; is_published: boolean } | null;
}

interface PageFormState {
  id?: string;
  title: string;
  slug: string;
  slugEdited: boolean;
  markdown: string;
  meta_title: string;
  meta_description: string;
  og_image_url: string;
  noindex: boolean;
  template: 'default' | 'full_width' | 'landing';
  is_published: boolean;
  show_in_header: boolean;
  show_in_footer: boolean;
  footer_group: string;
  nav_label: string;
  nav_order: number;
}

const EMPTY_PAGE_FORM: PageFormState = {
  title: '',
  slug: '',
  slugEdited: false,
  markdown: '',
  meta_title: '',
  meta_description: '',
  og_image_url: '',
  noindex: false,
  template: 'default',
  is_published: false,
  show_in_header: false,
  show_in_footer: true,
  footer_group: 'Company',
  nav_label: '',
  nav_order: 50,
};

interface MenuFormState {
  id?: string;
  label: string;
  linkMode: 'page' | 'custom';
  page_id: string;
  url: string;
  location: 'header' | 'footer';
  footer_group: string;
  sort_order: number;
  is_visible: boolean;
  open_in_new_tab: boolean;
}

const EMPTY_MENU_FORM: MenuFormState = {
  label: '',
  linkMode: 'custom',
  page_id: '',
  url: '/jobs',
  location: 'header',
  footer_group: 'Company',
  sort_order: 10,
  is_visible: true,
  open_in_new_tab: false,
};

export function AdminPagesMenusView() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'pages' | 'menus'>('pages');

  // Pages state
  const [pages, setPages] = useState<CmsPageRecord[]>([]);
  const [loadingPages, setLoadingPages] = useState(true);
  const [pageSearch, setPageSearch] = useState('');
  const [pageModalOpen, setPageModalOpen] = useState(false);
  const [pageForm, setPageForm] = useState<PageFormState>(EMPTY_PAGE_FORM);
  const [savingPage, setSavingPage] = useState(false);
  const [ogPickerOpen, setOgPickerOpen] = useState(false);
  const [deletePageTarget, setDeletePageTarget] = useState<CmsPageRecord | null>(null);

  // Menus state
  const [menuItems, setMenuItems] = useState<MenuItemWithJoin[]>([]);
  const [publishedPages, setPublishedPages] = useState<Array<{ id: string; title: string; slug: string }>>([]);
  const [enabledTools, setEnabledTools] = useState<ToolRegistryItem[]>([]);
  const [loadingMenus, setLoadingMenus] = useState(true);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [menuForm, setMenuForm] = useState<MenuFormState>(EMPTY_MENU_FORM);
  const [savingMenu, setSavingMenu] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  async function loadPages() {
    setLoadingPages(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'list_pages' },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to load pages.', 'error');
    } else {
      setPages((data?.pages as CmsPageRecord[]) || []);
    }
    setLoadingPages(false);
  }

  async function loadMenus() {
    setLoadingMenus(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'list_menus' },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to load site menus.', 'error');
    } else {
      setMenuItems((data?.items as MenuItemWithJoin[]) || []);
      setPublishedPages((data?.pages as Array<{ id: string; title: string; slug: string }>) || []);
      setEnabledTools((data?.tools as ToolRegistryItem[]) || []);
    }
    setLoadingMenus(false);
  }

  useEffect(() => {
    void loadPages();
    void loadMenus();
  }, []);

  const filteredPages = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter(
      (p) => p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)
    );
  }, [pages, pageSearch]);

  const headerMenus = useMemo(
    () => menuItems.filter((m) => m.location === 'header').sort((a, b) => a.sort_order - b.sort_order),
    [menuItems]
  );

  const footerMenus = useMemo(
    () => menuItems.filter((m) => m.location === 'footer').sort((a, b) => a.sort_order - b.sort_order),
    [menuItems]
  );

  const slugError = useMemo(() => {
    const s = slugify(pageForm.slug);
    if (!pageForm.slug.trim()) return null;
    if (!s) return 'Slug must contain letters or numbers.';
    if (RESERVED_SLUGS.has(s)) return `"${s}" is a reserved application route.`;
    return null;
  }, [pageForm.slug]);

  function openNewPage() {
    setPageForm(EMPTY_PAGE_FORM);
    setPageModalOpen(true);
  }

  function openEditPage(p: CmsPageRecord) {
    setPageForm({
      id: p.id,
      title: p.title,
      slug: p.slug,
      slugEdited: true,
      markdown: typeof p.content?.markdown === 'string' ? p.content.markdown : '',
      meta_title: p.meta_title || '',
      meta_description: p.meta_description || '',
      og_image_url: p.og_image_url || '',
      noindex: Boolean(p.noindex),
      template: p.template || 'default',
      is_published: Boolean(p.is_published),
      show_in_header: Boolean(p.show_in_header),
      show_in_footer: Boolean(p.show_in_footer),
      footer_group: p.footer_group || 'Company',
      nav_label: p.nav_label || '',
      nav_order: Number(p.nav_order ?? 50),
    });
    setPageModalOpen(true);
  }

  async function handleSavePage() {
    const cleanSlug = slugify(pageForm.slug || pageForm.title);
    if (!pageForm.title.trim()) {
      showToast('Page title is required.', 'error');
      return;
    }
    if (!cleanSlug || RESERVED_SLUGS.has(cleanSlug)) {
      showToast(`Slug "${cleanSlug}" is invalid or reserved.`, 'error');
      return;
    }

    setSavingPage(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: {
        action: 'save_page',
        page: {
          id: pageForm.id,
          title: pageForm.title.trim(),
          slug: cleanSlug,
          markdown: pageForm.markdown,
          meta_title: pageForm.meta_title.trim(),
          meta_description: pageForm.meta_description.trim(),
          og_image_url: pageForm.og_image_url.trim(),
          noindex: pageForm.noindex,
          template: pageForm.template,
          is_published: pageForm.is_published,
          show_in_header: pageForm.show_in_header,
          show_in_footer: pageForm.show_in_footer,
          footer_group: pageForm.footer_group.trim() || 'Company',
          nav_label: pageForm.nav_label.trim(),
          nav_order: Number(pageForm.nav_order) || 50,
        },
      },
    });
    setSavingPage(false);

    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to save page.', 'error');
      return;
    }

    showToast('Page saved and navigation menus synced.', 'success');
    setPageModalOpen(false);
    void loadPages();
    void loadMenus();
  }

  async function handleConfirmDeletePage() {
    if (!deletePageTarget) return;
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'delete_page', id: deletePageTarget.id },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to delete page.', 'error');
    } else {
      showToast('Page and linked menu entries removed.', 'success');
      setDeletePageTarget(null);
      void loadPages();
      void loadMenus();
    }
  }

  function openNewMenu(location: 'header' | 'footer') {
    setMenuForm({
      ...EMPTY_MENU_FORM,
      location,
      sort_order: (location === 'header' ? headerMenus.length : footerMenus.length) * 10 + 10,
    });
    setMenuModalOpen(true);
  }

  function openEditMenu(item: MenuItemWithJoin) {
    setMenuForm({
      id: item.id,
      label: item.label,
      linkMode: item.page_id ? 'page' : 'custom',
      page_id: item.page_id || '',
      url: item.url || '/',
      location: item.location,
      footer_group: item.footer_group || 'Company',
      sort_order: item.sort_order,
      is_visible: item.is_visible,
      open_in_new_tab: item.open_in_new_tab,
    });
    setMenuModalOpen(true);
  }

  async function handleSaveMenu() {
    if (!menuForm.label.trim()) {
      showToast('Menu label is required.', 'error');
      return;
    }
    const isPage = menuForm.linkMode === 'page';
    if (isPage && !menuForm.page_id) {
      showToast('Select a published page to link to.', 'error');
      return;
    }
    if (!isPage && !menuForm.url.trim()) {
      showToast('Enter a URL or internal path.', 'error');
      return;
    }

    setSavingMenu(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: {
        action: 'save_menu_item',
        item: {
          id: menuForm.id,
          label: menuForm.label.trim(),
          page_id: isPage ? menuForm.page_id : null,
          url: isPage ? null : menuForm.url.trim(),
          location: menuForm.location,
          footer_group: menuForm.location === 'footer' ? menuForm.footer_group.trim() || 'Company' : '',
          sort_order: Number(menuForm.sort_order) || 10,
          is_visible: menuForm.is_visible,
          open_in_new_tab: menuForm.open_in_new_tab,
        },
      },
    });
    setSavingMenu(false);

    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to save menu link.', 'error');
      return;
    }
    showToast('Menu link saved.', 'success');
    setMenuModalOpen(false);
    void loadMenus();
  }

  async function handleToggleVisibility(item: MenuItemWithJoin) {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: {
        action: 'save_menu_item',
        item: {
          id: item.id,
          label: item.label,
          page_id: item.page_id,
          url: item.url,
          location: item.location,
          footer_group: item.footer_group || 'Company',
          sort_order: item.sort_order,
          is_visible: !item.is_visible,
          open_in_new_tab: item.open_in_new_tab,
        },
      },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to update visibility.', 'error');
    } else {
      void loadMenus();
    }
  }

  async function handleDeleteMenu(id: string) {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'delete_menu_item', id },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to delete menu item.', 'error');
    } else {
      showToast('Menu link deleted.', 'success');
      void loadMenus();
    }
  }

  async function commitReorder(list: MenuItemWithJoin[]) {
    const updates = list.map((item, idx) => ({ id: item.id, sort_order: (idx + 1) * 10 }));
    setMenuItems((prev) =>
      prev.map((m) => {
        const hit = updates.find((u) => u.id === m.id);
        return hit ? { ...m, sort_order: hit.sort_order } : m;
      })
    );
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'reorder_menus', updates },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to save menu order.', 'error');
      void loadMenus();
    } else {
      showToast('Menu order updated.', 'success');
    }
  }

  function moveMenuItem(list: MenuItemWithJoin[], index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    void commitReorder(copy);
  }

  function handleDrop(list: MenuItemWithJoin[], targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    const fromIdx = list.findIndex((i) => i.id === draggedId);
    const toIdx = list.findIndex((i) => i.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const copy = [...list];
    const [removed] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, removed);
    setDraggedId(null);
    void commitReorder(copy);
  }

  const pageColumns: DataTableColumn<CmsPageRecord>[] = [
    {
      key: 'title',
      header: 'Page',
      render: (p) => (
        <div>
          <p className="font-semibold text-blue-950">{p.title}</p>
          <p className="font-mono text-[11px] text-slate-500">/p/{p.slug}</p>
        </div>
      ),
    },
    {
      key: 'template',
      header: 'Template',
      render: (p) => <span className="capitalize text-slate-600">{p.template.replace('_', ' ')}</span>,
    },
    {
      key: 'placement',
      header: 'Menu Placement',
      render: (p) => {
        const parts: string[] = [];
        if (p.show_in_header) parts.push('Header');
        if (p.show_in_footer) parts.push(`Footer (${p.footer_group || 'Company'})`);
        return (
          <span className="text-slate-600">
            {parts.length > 0 ? parts.join(' · ') : 'Unlisted'}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => (
        <StatusBadge
          label={p.is_published ? 'Published' : 'Draft'}
          tone={p.is_published ? 'success' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1.5">
          {p.is_published && (
            <a
              href={`/p/${p.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-blue-200 px-2 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-50"
              title="Open live page"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => openEditPage(p)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeletePageTarget(p)}
            className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
            title="Delete page"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  function renderMenuSection(
    title: string,
    location: 'header' | 'footer',
    items: MenuItemWithJoin[]
  ) {
    return (
      <div className="rounded-lg border border-blue-200 bg-white">
        <div className="flex items-center justify-between border-b border-blue-100 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-blue-950">{title}</h2>
            <p className="text-xs text-slate-500">Drag rows or use arrows to reorder navigation links.</p>
          </div>
          <button
            type="button"
            onClick={() => openNewMenu(location)}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-950"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Custom Link
          </button>
        </div>

        {loadingMenus ? (
          <div className="p-6 text-xs text-slate-500">Loading menu items...</div>
        ) : items.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">
            No {location} links configured yet. Default built-in navigation is displayed until you add links here.
          </div>
        ) : (
          <ul className="divide-y divide-blue-100">
            {items.map((item, idx) => {
              const targetUrl = item.page_id && item.pages?.slug ? `/p/${item.pages.slug}` : item.url || '/';
              return (
                <li
                  key={item.id}
                  draggable
                  onDragStart={() => setDraggedId(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDrop(items, item.id)}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-blue-50/30"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-blue-950">{item.label}</span>
                        {location === 'footer' && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-900">
                            {item.footer_group || 'Company'}
                          </span>
                        )}
                        {!item.is_visible && <StatusBadge label="Hidden" tone="neutral" />}
                      </div>
                      <p className="truncate font-mono text-[11px] text-slate-500">
                        {targetUrl}
                        {item.page_id && item.pages && !item.pages.is_published && ' (Linked page unpublished)'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveMenuItem(items, idx, -1)}
                      className="rounded border border-blue-200 p-1 text-blue-900 hover:bg-blue-50 disabled:opacity-40"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveMenuItem(items, idx, 1)}
                      className="rounded border border-blue-200 p-1 text-blue-900 hover:bg-blue-50 disabled:opacity-40"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVisibility(item)}
                      className="rounded border border-blue-200 px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-50"
                    >
                      {item.is_visible ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditMenu(item)}
                      className="rounded border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMenu(item.id)}
                      className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                      title="Delete menu item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-blue-950">Pages & Site Menus</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Create custom CMS pages with shortcodes and organise header and footer navigation menus.
          </p>
        </div>
        <div className="inline-flex overflow-hidden rounded-md border border-blue-200 bg-white text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('pages')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 ${
              tab === 'pages' ? 'bg-blue-900 text-white' : 'text-blue-900 hover:bg-blue-50'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Pages ({pages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('menus')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 ${
              tab === 'menus' ? 'bg-blue-900 text-white' : 'text-blue-900 hover:bg-blue-50'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Site Menus ({menuItems.length})
          </button>
        </div>
      </div>

      {tab === 'pages' ? (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={pageSearch}
                onChange={(e) => setPageSearch(e.target.value)}
                placeholder="Search pages by title or slug..."
                className="w-full rounded-md border border-blue-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-900 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={openNewPage}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New Page
            </button>
          </div>

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <DataTable
              columns={pageColumns}
              rows={filteredPages}
              rowKey={(p) => p.id}
              loading={loadingPages}
              emptyState={
                <EmptyState
                  icon={FileText}
                  title="No CMS pages yet"
                  description="Create About, Privacy Policy, Cookie Policy, Terms, or landing pages and place them directly into your header or footer."
                  action={
                    <button
                      type="button"
                      onClick={openNewPage}
                      className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
                    >
                      Create First Page
                    </button>
                  }
                />
              }
            />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {renderMenuSection('Header Navigation', 'header', headerMenus)}
          {renderMenuSection('Footer Navigation', 'footer', footerMenus)}
        </div>
      )}

      {/* Page Builder Modal */}
      <Modal
        open={pageModalOpen}
        onClose={() => setPageModalOpen(false)}
        title={pageForm.id ? 'Edit CMS Page' : 'Create CMS Page'}
        subtitle="Published pages can appear automatically in Header or Footer navigation and support {{tool:slug}} shortcodes."
        maxWidthClass="max-w-4xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPageModalOpen(false)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingPage || Boolean(slugError)}
              onClick={() => void handleSavePage()}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {savingPage ? 'Saving...' : pageForm.is_published ? 'Save & Publish' : 'Save Draft'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Page Title" required>
              <input
                type="text"
                value={pageForm.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setPageForm((prev) => ({
                    ...prev,
                    title,
                    slug: prev.slugEdited ? prev.slug : slugify(title),
                  }));
                }}
                placeholder="e.g. About PMJobsUK"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-900 focus:outline-none"
              />
            </FormField>

            <FormField
              label="URL Slug"
              required
              hint={`Accessible at /p/${slugify(pageForm.slug || pageForm.title) || 'slug'} and /${slugify(pageForm.slug || pageForm.title) || 'slug'}`}
              error={slugError}
            >
              <input
                type="text"
                value={pageForm.slug}
                onChange={(e) =>
                  setPageForm((prev) => ({ ...prev, slug: e.target.value, slugEdited: true }))
                }
                placeholder="about-pmjobsuk"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-900 focus:outline-none"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Template">
              <select
                value={pageForm.template}
                onChange={(e) =>
                  setPageForm((prev) => ({
                    ...prev,
                    template: e.target.value as 'default' | 'full_width' | 'landing',
                  }))
                }
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="default">Default (Prose container)</option>
                <option value="full_width">Full Width</option>
                <option value="landing">Landing (Hero banner)</option>
              </select>
            </FormField>

            <FormField label="Publishing Status">
              <select
                value={pageForm.is_published ? 'published' : 'draft'}
                onChange={(e) =>
                  setPageForm((prev) => ({ ...prev, is_published: e.target.value === 'published' }))
                }
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="draft">Draft (hidden from public)</option>
                <option value="published">Published (live)</option>
              </select>
            </FormField>

            <FormField label="Search Indexing">
              <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={pageForm.noindex}
                  onChange={(e) => setPageForm((prev) => ({ ...prev, noindex: e.target.checked }))}
                />
                Set noindex, nofollow
              </label>
            </FormField>
          </div>

          {/* Menu placement */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-3">
            <p className="text-xs font-bold text-blue-950">Where should this page appear?</p>
            <div className="flex flex-wrap gap-6 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageForm.show_in_header}
                  onChange={(e) =>
                    setPageForm((prev) => ({ ...prev, show_in_header: e.target.checked }))
                  }
                />
                Header navigation
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageForm.show_in_footer}
                  onChange={(e) =>
                    setPageForm((prev) => ({ ...prev, show_in_footer: e.target.checked }))
                  }
                />
                Footer navigation
              </label>
            </div>

            {(pageForm.show_in_header || pageForm.show_in_footer) && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                <FormField label="Navigation Label">
                  <input
                    type="text"
                    value={pageForm.nav_label}
                    onChange={(e) => setPageForm((prev) => ({ ...prev, nav_label: e.target.value }))}
                    placeholder={pageForm.title || 'Menu link text'}
                    className="w-full rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs"
                  />
                </FormField>
                {pageForm.show_in_footer && (
                  <FormField label="Footer Column Group">
                    <input
                      list="footer-group-options"
                      value={pageForm.footer_group}
                      onChange={(e) =>
                        setPageForm((prev) => ({ ...prev, footer_group: e.target.value }))
                      }
                      className="w-full rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs"
                    />
                    <datalist id="footer-group-options">
                      <option value="Company" />
                      <option value="Resources" />
                      <option value="Legal" />
                      <option value="Account" />
                    </datalist>
                  </FormField>
                )}
                <FormField label="Sort Order">
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={pageForm.nav_order}
                    onChange={(e) =>
                      setPageForm((prev) => ({ ...prev, nav_order: Number(e.target.value) || 50 }))
                    }
                    className="w-full rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs"
                  />
                </FormField>
              </div>
            )}
          </div>

          <FormField label="Page Content (Markdown & {{tool:slug}} shortcodes)">
            <MarkdownEditor
              value={pageForm.markdown}
              onChange={(markdown) => setPageForm((prev) => ({ ...prev, markdown }))}
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 border-t border-blue-100 pt-4 sm:grid-cols-2">
            <FormField label="SEO Meta Title">
              <input
                type="text"
                value={pageForm.meta_title}
                onChange={(e) => setPageForm((prev) => ({ ...prev, meta_title: e.target.value }))}
                placeholder="Defaults to page title"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>
            <FormField label="OpenGraph Image URL">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pageForm.og_image_url}
                  onChange={(e) => setPageForm((prev) => ({ ...prev, og_image_url: e.target.value }))}
                  placeholder="https://..."
                  className="flex-1 rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setOgPickerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  Pick
                </button>
              </div>
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="SEO Meta Description">
                <textarea
                  rows={2}
                  value={pageForm.meta_description}
                  onChange={(e) =>
                    setPageForm((prev) => ({ ...prev, meta_description: e.target.value }))
                  }
                  placeholder="140–160 character UK summary for search engines"
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
              </FormField>
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete Page Warning Modal */}
      <Modal
        open={Boolean(deletePageTarget)}
        onClose={() => setDeletePageTarget(null)}
        title="Delete CMS Page"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeletePageTarget(null)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDeletePage()}
              className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              Delete Page & Sync Menus
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-700">
          Are you sure you want to delete <strong>{deletePageTarget?.title}</strong>? Any Header or Footer
          menu items linked to <span className="font-mono">/p/{deletePageTarget?.slug}</span> will also be
          removed automatically.
        </p>
      </Modal>

      {/* Menu Link Modal */}
      <Modal
        open={menuModalOpen}
        onClose={() => setMenuModalOpen(false)}
        title={menuForm.id ? 'Edit Menu Link' : 'Add Menu Link'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setMenuModalOpen(false)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingMenu}
              onClick={() => void handleSaveMenu()}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              {savingMenu ? 'Saving...' : 'Save Link'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Link Label" required>
            <input
              type="text"
              value={menuForm.label}
              onChange={(e) => setMenuForm((prev) => ({ ...prev, label: e.target.value }))}
              placeholder="e.g. Salary Checker"
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Menu Location">
              <select
                value={menuForm.location}
                onChange={(e) =>
                  setMenuForm((prev) => ({ ...prev, location: e.target.value as 'header' | 'footer' }))
                }
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
              >
                <option value="header">Header</option>
                <option value="footer">Footer</option>
              </select>
            </FormField>

            {menuForm.location === 'footer' ? (
              <FormField label="Footer Group">
                <input
                  list="menu-footer-groups"
                  value={menuForm.footer_group}
                  onChange={(e) =>
                    setMenuForm((prev) => ({ ...prev, footer_group: e.target.value }))
                  }
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
                <datalist id="menu-footer-groups">
                  <option value="Company" />
                  <option value="Resources" />
                  <option value="Legal" />
                  <option value="Account" />
                </datalist>
              </FormField>
            ) : (
              <FormField label="Sort Order">
                <input
                  type="number"
                  value={menuForm.sort_order}
                  onChange={(e) =>
                    setMenuForm((prev) => ({ ...prev, sort_order: Number(e.target.value) || 10 }))
                  }
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
              </FormField>
            )}
          </div>

          <FormField label="Link Target">
            <div className="flex gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={menuForm.linkMode === 'custom'}
                  onChange={() => setMenuForm((prev) => ({ ...prev, linkMode: 'custom' }))}
                />
                Route or URL
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={menuForm.linkMode === 'page'}
                  onChange={() => setMenuForm((prev) => ({ ...prev, linkMode: 'page' }))}
                />
                CMS Page
              </label>
            </div>
          </FormField>

          {menuForm.linkMode === 'page' ? (
            <FormField label="Select Published Page">
              <select
                value={menuForm.page_id}
                onChange={(e) => setMenuForm((prev) => ({ ...prev, page_id: e.target.value }))}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">Choose a page...</option>
                {publishedPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} (/p/{p.slug})
                  </option>
                ))}
              </select>
            </FormField>
          ) : (
            <FormField label="URL or Internal Path" hint="Use /path for internal pages or https:// for external links.">
              <input
                list="quick-route-presets"
                value={menuForm.url}
                onChange={(e) => setMenuForm((prev) => ({ ...prev, url: e.target.value }))}
                placeholder="/jobs"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
              <datalist id="quick-route-presets">
                <option value="/jobs" />
                <option value="/tools" />
                <option value="/blog" />
                <option value="/employers/register" />
                {enabledTools.map((t) => (
                  <option key={t.id} value={t.route_path || `/tools/${t.slug}`} />
                ))}
              </datalist>
            </FormField>
          )}

          <div className="flex flex-wrap gap-6 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={menuForm.is_visible}
                onChange={(e) => setMenuForm((prev) => ({ ...prev, is_visible: e.target.checked }))}
              />
              Visible in navigation
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={menuForm.open_in_new_tab}
                onChange={(e) =>
                  setMenuForm((prev) => ({ ...prev, open_in_new_tab: e.target.checked }))
                }
              />
              Open in new tab
            </label>
          </div>
        </div>
      </Modal>

      <MediaPickerModal
        open={ogPickerOpen}
        onClose={() => setOgPickerOpen(false)}
        title="Select OpenGraph Image"
        onSelect={(asset) => setPageForm((prev) => ({ ...prev, og_image_url: asset.public_url }))}
      />
    </div>
  );
}
