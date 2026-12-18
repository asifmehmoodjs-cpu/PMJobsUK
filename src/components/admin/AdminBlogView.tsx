import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  Star,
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
import type { BlogPostRecord } from '../../../lib/supabase/types';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 110);
}

function getPostStatus(post: BlogPostRecord): 'published' | 'scheduled' | 'draft' {
  if (!post.is_published) return 'draft';
  if (post.published_at && new Date(post.published_at).getTime() > Date.now()) {
    return 'scheduled';
  }
  return 'published';
}

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface PostFormState {
  id?: string;
  title: string;
  slug: string;
  slugEdited: boolean;
  excerpt: string;
  body_markdown: string;
  cover_image_url: string;
  category: string;
  tagsText: string;
  author_name: string;
  seo_title: string;
  meta_description: string;
  canonical_url: string;
  is_featured: boolean;
  publishMode: 'draft' | 'now' | 'scheduled';
  scheduledLocal: string;
}

const EMPTY_POST: PostFormState = {
  title: '',
  slug: '',
  slugEdited: false,
  excerpt: '',
  body_markdown: '',
  cover_image_url: '',
  category: 'Career Advice',
  tagsText: '',
  author_name: 'PMJobsUK Editorial',
  seo_title: '',
  meta_description: '',
  canonical_url: '',
  is_featured: false,
  publishMode: 'draft',
  scheduledLocal: '',
};

export function AdminBlogView() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'posts' | 'categories'>('posts');
  const [posts, setPosts] = useState<BlogPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'scheduled' | 'draft'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PostFormState>(EMPTY_POST);
  const [saving, setSaving] = useState(false);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);

  const [renameTarget, setRenameTarget] = useState<{ from: string; to: string } | null>(null);
  const [renaming, setRenaming] = useState(false);

  async function loadPosts() {
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'list_posts' },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to load blog posts.', 'error');
    } else {
      setPosts((data?.posts as BlogPostRecord[]) || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadPosts();
  }, []);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (statusFilter !== 'all' && getPostStatus(p) !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    });
  }, [posts, search, statusFilter]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      const cat = p.category || 'Career Advice';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [posts]);

  function openNewPost() {
    setForm(EMPTY_POST);
    setModalOpen(true);
  }

  function openEditPost(p: BlogPostRecord) {
    const status = getPostStatus(p);
    setForm({
      id: p.id,
      title: p.title,
      slug: p.slug,
      slugEdited: true,
      excerpt: p.excerpt || '',
      body_markdown: p.body_markdown || '',
      cover_image_url: p.cover_image_url || '',
      category: p.category || 'Career Advice',
      tagsText: (p.tags || []).join(', '),
      author_name: p.author_name || 'PMJobsUK Editorial',
      seo_title: p.seo_title || p.meta_title || '',
      meta_description: p.meta_description || '',
      canonical_url: p.canonical_url || '',
      is_featured: Boolean(p.is_featured),
      publishMode: status === 'scheduled' ? 'scheduled' : status === 'published' ? 'now' : 'draft',
      scheduledLocal: toDatetimeLocal(p.published_at),
    });
    setModalOpen(true);
  }

  async function handleSavePost() {
    const cleanSlug = slugify(form.slug || form.title);
    if (!form.title.trim() || !cleanSlug) {
      showToast('Post title and slug are required.', 'error');
      return;
    }

    let isPublished = false;
    let publishedAt: string | null = null;
    if (form.publishMode === 'now') {
      isPublished = true;
      publishedAt = form.scheduledLocal ? new Date(form.scheduledLocal).toISOString() : new Date().toISOString();
      if (new Date(publishedAt).getTime() > Date.now()) {
        publishedAt = new Date().toISOString();
      }
    } else if (form.publishMode === 'scheduled') {
      if (!form.scheduledLocal) {
        showToast('Choose a future date and time for scheduled publishing.', 'error');
        return;
      }
      isPublished = true;
      publishedAt = new Date(form.scheduledLocal).toISOString();
    }

    const tags = form.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);

    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: {
        action: 'save_post',
        post: {
          id: form.id,
          title: form.title.trim(),
          slug: cleanSlug,
          excerpt: form.excerpt.trim(),
          body_markdown: form.body_markdown,
          cover_image_url: form.cover_image_url.trim(),
          category: form.category.trim() || 'Career Advice',
          tags,
          author_name: form.author_name.trim() || 'PMJobsUK Editorial',
          meta_title: form.seo_title.trim(),
          seo_title: form.seo_title.trim(),
          meta_description: form.meta_description.trim(),
          canonical_url: form.canonical_url.trim(),
          is_featured: form.is_featured,
          is_published: isPublished,
          published_at: publishedAt,
        },
      },
    });
    setSaving(false);

    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to save blog post.', 'error');
      return;
    }

    showToast('Blog post saved.', 'success');
    setModalOpen(false);
    void loadPosts();
  }

  async function handleDuplicate(id: string) {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'duplicate_post', id },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to duplicate post.', 'error');
    } else {
      showToast('Post duplicated as draft.', 'success');
      void loadPosts();
    }
  }

  async function handleDelete(id: string) {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'delete_post', id },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to delete post.', 'error');
    } else {
      showToast('Post deleted.', 'success');
      void loadPosts();
    }
  }

  async function handleRenameCategory() {
    if (!renameTarget || !renameTarget.to.trim()) return;
    setRenaming(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: {
        action: 'rename_category',
        fromCategory: renameTarget.from,
        toCategory: renameTarget.to.trim(),
      },
    });
    setRenaming(false);
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to rename category.', 'error');
    } else {
      showToast('Category updated across posts.', 'success');
      setRenameTarget(null);
      void loadPosts();
    }
  }

  const columns: DataTableColumn<BlogPostRecord>[] = [
    {
      key: 'title',
      header: 'Article',
      render: (p) => (
        <div className="max-w-md">
          <div className="flex items-center gap-1.5">
            {p.is_featured && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" />}
            <span className="font-semibold text-blue-950">{p.title}</span>
          </div>
          <p className="truncate font-mono text-[11px] text-slate-500">/blog/{p.slug}</p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (p) => <span className="text-slate-700">{p.category}</span>,
    },
    {
      key: 'reading',
      header: 'Read Time',
      render: (p) => <span className="text-slate-600">{p.reading_minutes || 1} min</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => {
        const st = getPostStatus(p);
        return (
          <div className="space-y-0.5">
            <StatusBadge
              label={st === 'published' ? 'Published' : st === 'scheduled' ? 'Scheduled' : 'Draft'}
              tone={st === 'published' ? 'success' : st === 'scheduled' ? 'info' : 'neutral'}
            />
            {st === 'scheduled' && p.published_at && (
              <p className="text-[10px] text-slate-500">
                {new Date(p.published_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (p) => (
        <div className="inline-flex items-center gap-1.5">
          {getPostStatus(p) === 'published' && (
            <a
              href={`/blog/${p.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-blue-200 p-1 text-blue-900 hover:bg-blue-50"
              title="Open article"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => void handleDuplicate(p.id)}
            className="rounded border border-blue-200 p-1 text-blue-900 hover:bg-blue-50"
            title="Duplicate as draft"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openEditPost(p)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => void handleDelete(p.id)}
            className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
            title="Delete post"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-blue-950">Blog Posts & Editorial</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Publish UK Project Management articles, schedule future releases, and manage categories.
          </p>
        </div>
        <div className="inline-flex overflow-hidden rounded-md border border-blue-200 bg-white text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('posts')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 ${
              tab === 'posts' ? 'bg-blue-900 text-white' : 'text-blue-900 hover:bg-blue-50'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Articles ({posts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 ${
              tab === 'categories' ? 'bg-blue-900 text-white' : 'text-blue-900 hover:bg-blue-50'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Categories ({categories.length})
          </button>
        </div>
      </div>

      {tab === 'posts' ? (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search articles..."
                  className="w-full rounded-md border border-blue-200 bg-white py-2 pr-3 pl-8 text-xs"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | 'published' | 'scheduled' | 'draft')
                }
                className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="all">All statuses</option>
                <option value="published">Published</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft</option>
              </select>
            </div>
            <button
              type="button"
              onClick={openNewPost}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" />
              New Article
            </button>
          </div>

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <DataTable
              columns={columns}
              rows={filteredPosts}
              rowKey={(p) => p.id}
              loading={loading}
              emptyState={
                <EmptyState
                  icon={FileText}
                  title="No blog articles found"
                  description="Write UK PM career advice, IR35 contracting guides, and PRINCE2/APM breakdowns here."
                  action={
                    <button
                      type="button"
                      onClick={openNewPost}
                      className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white"
                    >
                      Write First Article
                    </button>
                  }
                />
              }
            />
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-blue-200 bg-white">
          <div className="border-b border-blue-100 px-5 py-3.5">
            <h2 className="text-sm font-bold text-blue-950">Categories Manager</h2>
            <p className="text-xs text-slate-500">
              Rename or merge categories across existing articles.
            </p>
          </div>
          {categories.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">Categories appear once articles exist.</div>
          ) : (
            <ul className="divide-y divide-blue-100">
              {categories.map(([cat, count]) => (
                <li key={cat} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <p className="text-xs font-semibold text-blue-950">{cat}</p>
                    <p className="text-[11px] text-slate-500">
                      {count} {count === 1 ? 'article' : 'articles'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRenameTarget({ from: cat, to: cat })}
                    className="rounded border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                  >
                    Rename / Merge
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Article Editor Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Article' : 'New Article'}
        subtitle="Reading time is calculated automatically on save. Published articles appear in /blog and /rss.xml."
        maxWidthClass="max-w-4xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSavePost()}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Article'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Article Title" required>
              <input
                type="text"
                value={form.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    title,
                    slug: prev.slugEdited ? prev.slug : slugify(title),
                  }));
                }}
                placeholder="e.g. Inside vs Outside IR35 for UK Programme Managers"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>
            <FormField label="URL Slug" required hint={`/blog/${slugify(form.slug || form.title) || 'slug'}`}>
              <input
                type="text"
                value={form.slug}
                onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value, slugEdited: true }))}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
          </div>

          <FormField label="Excerpt">
            <textarea
              rows={2}
              value={form.excerpt}
              onChange={(e) => setForm((prev) => ({ ...prev, excerpt: e.target.value }))}
              placeholder="Brief 1–2 sentence summary shown on the blog index..."
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Category">
              <input
                list="blog-category-options"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
              <datalist id="blog-category-options">
                <option value="Career Advice" />
                <option value="IR35 & Contracting" />
                <option value="Certifications" />
                <option value="PMO & Delivery" />
                <option value="Salary & Market" />
              </datalist>
            </FormField>
            <FormField label="Tags (comma separated)">
              <input
                type="text"
                value={form.tagsText}
                onChange={(e) => setForm((prev) => ({ ...prev, tagsText: e.target.value }))}
                placeholder="PRINCE2, IR35, London"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>
            <FormField label="Author Name">
              <input
                type="text"
                value={form.author_name}
                onChange={(e) => setForm((prev) => ({ ...prev, author_name: e.target.value }))}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>
          </div>

          <FormField label="Cover Image URL">
            <div className="flex gap-2">
              <input
                type="text"
                value={form.cover_image_url}
                onChange={(e) => setForm((prev) => ({ ...prev, cover_image_url: e.target.value }))}
                placeholder="https://..."
                className="flex-1 rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => setCoverPickerOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Pick from Media
              </button>
            </div>
          </FormField>

          <FormField label="Article Body (Markdown & {{tool:slug}})">
            <MarkdownEditor
              value={form.body_markdown}
              onChange={(body_markdown) => setForm((prev) => ({ ...prev, body_markdown }))}
            />
          </FormField>

          <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-3">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField label="Publishing Status">
                <select
                  value={form.publishMode}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      publishMode: e.target.value as 'draft' | 'now' | 'scheduled',
                    }))
                  }
                  className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="now">Publish now</option>
                  <option value="scheduled">Schedule for future</option>
                </select>
              </FormField>
              {form.publishMode === 'scheduled' && (
                <FormField label="Scheduled Date & Time">
                  <input
                    type="datetime-local"
                    value={form.scheduledLocal}
                    onChange={(e) => setForm((prev) => ({ ...prev, scheduledLocal: e.target.value }))}
                    className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
                  />
                </FormField>
              )}
              <FormField label="Featured Highlight">
                <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
                  />
                  Pin as featured article on /blog
                </label>
              </FormField>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-blue-100 pt-4 sm:grid-cols-2">
            <FormField label="SEO Title Override">
              <input
                type="text"
                value={form.seo_title}
                onChange={(e) => setForm((prev) => ({ ...prev, seo_title: e.target.value }))}
                placeholder="Defaults to article title"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>
            <FormField label="Canonical URL Override">
              <input
                type="text"
                value={form.canonical_url}
                onChange={(e) => setForm((prev) => ({ ...prev, canonical_url: e.target.value }))}
                placeholder="Optional https://..."
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="SEO Meta Description">
                <textarea
                  rows={2}
                  value={form.meta_description}
                  onChange={(e) => setForm((prev) => ({ ...prev, meta_description: e.target.value }))}
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
              </FormField>
            </div>
          </div>
        </div>
      </Modal>

      {/* Rename Category Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename or Merge Category"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={renaming}
              onClick={() => void handleRenameCategory()}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white"
            >
              {renaming ? 'Updating...' : 'Update Category'}
            </button>
          </>
        }
      >
        <FormField
          label={`Rename "${renameTarget?.from || ''}" to`}
          hint="If the target category already exists, matching articles will merge into it."
        >
          <input
            type="text"
            value={renameTarget?.to || ''}
            onChange={(e) =>
              setRenameTarget((prev) => (prev ? { ...prev, to: e.target.value } : null))
            }
            className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
          />
        </FormField>
      </Modal>

      <MediaPickerModal
        open={coverPickerOpen}
        onClose={() => setCoverPickerOpen(false)}
        title="Select Blog Cover Image"
        onSelect={(asset) => setForm((prev) => ({ ...prev, cover_image_url: asset.public_url }))}
      />
    </div>
  );
}
