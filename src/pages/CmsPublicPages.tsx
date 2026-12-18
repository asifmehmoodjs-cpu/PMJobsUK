import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  FileText,
  Lock,
  Rss,
  Search,
  Share2,
  User,
  Wrench,
} from 'lucide-react';
import { PageMeta } from '../components/PageMeta';
import { SafeMarkdown, sanitizeImageSrc } from '../components/cms/SafeMarkdown';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/ui/Toast';
import { NotFoundPage } from './PublicPages';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../lib/supabase/client';
import type { BlogPostRecord, CmsPageRecord, ToolRegistryItem } from '../../lib/supabase/types';

function isPostLive(post: BlogPostRecord): boolean {
  if (!post.is_published) return false;
  if (!post.published_at) return true;
  return new Date(post.published_at).getTime() <= Date.now();
}

function useEnabledToolsMap() {
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);
  useEffect(() => {
    if (!isSupabaseClientConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('is_enabled', true)
      .order('sort_order', { ascending: true })
      .then(({ data }) => setTools((data as ToolRegistryItem[]) || []));
  }, []);

  const toolsMap = useMemo(
    () =>
      tools.reduce<Record<string, ToolRegistryItem>>((acc, t) => {
        acc[t.slug] = t;
        return acc;
      }, {}),
    [tools]
  );

  return { tools, toolsMap };
}

export function CmsPageView() {
  const { slug } = useParams<{ slug: string }>();
  const { toolsMap } = useEnabledToolsMap();
  const [page, setPage] = useState<CmsPageRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('pages')
      .select('*')
      .eq('slug', slug.toLowerCase())
      .eq('is_published', true)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          setPage((data as CmsPageRecord | null) || null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <div className="h-64 animate-pulse rounded-lg border border-blue-200 bg-white" />
      </main>
    );
  }

  if (!page) {
    return <NotFoundPage />;
  }

  const markdown = typeof page.content?.markdown === 'string' ? page.content.markdown : '';
  const containerClass =
    page.template === 'full_width'
      ? 'max-w-6xl'
      : page.template === 'landing'
      ? 'max-w-5xl'
      : 'max-w-3xl';

  return (
    <main className={`mx-auto w-full ${containerClass} flex-1 px-6 py-8`}>
      <PageMeta
        title={page.meta_title || page.title}
        description={page.meta_description || undefined}
        ogImage={page.og_image_url || undefined}
        noindex={page.noindex}
        canonicalPath={`/p/${page.slug}`}
      />

      {page.template === 'landing' ? (
        <div className="mb-8 rounded-lg bg-blue-900 px-6 py-8 text-white">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">{page.title}</h1>
          {page.meta_description && (
            <p className="mt-2 max-w-2xl text-sm text-blue-100">{page.meta_description}</p>
          )}
        </div>
      ) : null}

      <article className="rounded-lg border border-blue-200 bg-white p-6 sm:p-8">
        {page.template !== 'landing' && (
          <header className="mb-6 border-b border-blue-100 pb-4">
            <h1 className="text-2xl font-bold text-blue-950 sm:text-3xl">{page.title}</h1>
          </header>
        )}
        <SafeMarkdown markdown={markdown} toolsMap={toolsMap} />
      </article>
    </main>
  );
}

const BLOG_PAGE_SIZE = 9;

export function BlogIndexPage() {
  const { tag } = useParams<{ tag?: string }>();
  const decodedTag = tag ? decodeURIComponent(tag) : '';
  const [posts, setPosts] = useState<BlogPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [decodedTag, search, category]);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    const nowIso = new Date().toISOString();
    supabase
      .from('posts')
      .select('*')
      .eq('is_published', true)
      .or(`published_at.is.null,published_at.lte.${nowIso}`)
      .order('is_featured', { ascending: false })
      .order('published_at', { ascending: false })
      .then(({ data }) => {
        if (!cancelled) {
          const live = ((data as BlogPostRecord[]) || []).filter(isPostLive);
          setPosts(live);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      if (p.category) set.add(p.category);
    }
    return ['all', ...Array.from(set).sort()];
  }, [posts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (decodedTag && !(p.tags || []).some((t) => t.toLowerCase() === decodedTag.toLowerCase())) {
        return false;
      }
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [posts, decodedTag, category, search]);

  const featuredPost = !decodedTag && category === 'all' && !search.trim()
    ? filtered.find((p) => p.is_featured) || null
    : null;

  const gridPosts = useMemo(() => {
    const rest = featuredPost ? filtered.filter((p) => p.id !== featuredPost.id) : filtered;
    const start = (page - 1) * BLOG_PAGE_SIZE;
    return {
      items: rest.slice(start, start + BLOG_PAGE_SIZE),
      totalPages: Math.max(1, Math.ceil(rest.length / BLOG_PAGE_SIZE)),
    };
  }, [filtered, featuredPost, page]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <PageMeta
        title={decodedTag ? `${decodedTag} Articles — UK PM Career Blog` : 'UK PM Career Blog'}
        description="Practical guidance on UK Project Management, PRINCE2, APM ChPP, IR35 contracting, PMO leadership, and salary trends."
        canonicalPath={decodedTag ? `/blog/tag/${encodeURIComponent(decodedTag)}` : '/blog'}
      />

      <div className="mb-8 flex flex-col justify-between gap-4 rounded-lg bg-blue-900 px-6 py-6 text-white sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-blue-200">Editorial & Guides</p>
          <h1 className="mt-1 text-2xl font-bold text-white">PMJobsUK Career Blog</h1>
          <p className="mt-1 text-sm text-blue-100">
            UK delivery insights, IR35 breakdowns, certification comparisons, and hiring advice.
          </p>
        </div>
        <a
          href="/rss.xml"
          className="inline-flex items-center gap-1.5 self-start rounded-md border border-blue-700 bg-blue-950/60 px-3 py-1.5 text-xs font-semibold text-blue-100 hover:bg-blue-950 sm:self-auto"
        >
          <Rss className="h-3.5 w-3.5 text-teal-400" />
          RSS Feed
        </a>
      </div>

      {/* Filters */}
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                category === cat
                  ? 'border-blue-900 bg-blue-900 text-white'
                  : 'border-blue-200 bg-white text-blue-900 hover:bg-blue-50'
              }`}
            >
              {cat === 'all' ? 'All topics' : cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search articles..."
            className="w-full rounded-md border border-blue-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-900 focus:outline-none"
          />
        </div>
      </div>

      {decodedTag && (
        <div className="mb-6 flex items-center justify-between rounded-md border border-blue-200 bg-white px-4 py-2.5 text-xs">
          <span className="text-slate-700">
            Showing articles tagged <strong className="text-blue-950">#{decodedTag}</strong>
          </span>
          <Link to="/blog" className="font-semibold text-teal-700 hover:underline">
            Clear tag filter
          </Link>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-lg border border-blue-200 bg-white" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No published articles match your filter"
          description="UK Project Management guides, interview insights, and contracting articles published from the CMS appear here."
        />
      ) : (
        <div className="space-y-8">
          {/* Featured Highlight */}
          {featuredPost && (
            <Link
              to={`/blog/${featuredPost.slug}`}
              className="grid grid-cols-1 overflow-hidden rounded-lg border border-blue-200 bg-white transition-colors hover:border-blue-900 lg:grid-cols-2"
            >
              {sanitizeImageSrc(featuredPost.cover_image_url) ? (
                <div className="aspect-video w-full bg-slate-100 lg:aspect-auto lg:h-full">
                  <img
                    src={featuredPost.cover_image_url}
                    alt={featuredPost.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex min-h-48 items-center justify-center bg-blue-950 p-6 text-blue-200">
                  <FileText className="h-12 w-12" />
                </div>
              )}
              <div className="flex flex-col justify-between p-6">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                    <span>Featured Guide</span>
                    <span>·</span>
                    <span>{featuredPost.category}</span>
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-blue-950">{featuredPost.title}</h2>
                  {featuredPost.excerpt && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{featuredPost.excerpt}</p>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                  <span>{featuredPost.author_name}</span>
                  <span>{featuredPost.reading_minutes || 1} min read</span>
                  {featuredPost.published_at && (
                    <span>
                      {new Date(featuredPost.published_at).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          )}

          {/* Article Grid */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {gridPosts.items.map((post) => {
              const img = sanitizeImageSrc(post.cover_image_url);
              return (
                <article
                  key={post.id}
                  className="flex flex-col overflow-hidden rounded-lg border border-blue-200 bg-white transition-colors hover:border-blue-900"
                >
                  <Link to={`/blog/${post.slug}`} className="block aspect-video w-full overflow-hidden bg-blue-50">
                    {img ? (
                      <img src={img} alt={post.title} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-blue-900/5 text-blue-900/30">
                        <FileText className="h-8 w-8" />
                      </div>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <p className="text-[11px] font-semibold text-teal-700">{post.category}</p>
                      <Link to={`/blog/${post.slug}`}>
                        <h2 className="mt-1 text-base font-bold text-blue-950 hover:text-blue-900">
                          {post.title}
                        </h2>
                      </Link>
                      {post.excerpt && (
                        <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                          {post.excerpt}
                        </p>
                      )}
                    </div>
                    <div className="mt-4 space-y-2 border-t border-blue-100 pt-3">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{post.reading_minutes || 1} min read</span>
                        {post.published_at && (
                          <span>
                            {new Date(post.published_at).toLocaleDateString('en-GB', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </div>
                      {(post.tags || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {post.tags.slice(0, 3).map((t) => (
                            <Link
                              key={t}
                              to={`/blog/tag/${encodeURIComponent(t)}`}
                              className="rounded border border-blue-100 bg-blue-50/50 px-2 py-0.5 text-[10px] font-medium text-blue-900 hover:bg-blue-100"
                            >
                              #{t}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {gridPosts.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-900 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-slate-600">
                Page {page} of {gridPosts.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= gridPosts.totalPages}
                onClick={() => setPage((p) => Math.min(gridPosts.totalPages, p + 1))}
                className="rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-900 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const { showToast } = useToast();
  const { toolsMap } = useEnabledToolsMap();
  const [post, setPost] = useState<BlogPostRecord | null>(null);
  const [related, setRelated] = useState<BlogPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!slug || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('posts')
      .select('*')
      .eq('slug', slug.toLowerCase())
      .eq('is_published', true)
      .maybeSingle()
      .then(async ({ data }) => {
        if (cancelled) return;
        const found = data as BlogPostRecord | null;
        if (!found || !isPostLive(found)) {
          setPost(null);
          setLoading(false);
          return;
        }
        setPost(found);
        setLoading(false);

        const { data: relData } = await supabase
          .from('posts')
          .select('*')
          .eq('is_published', true)
          .eq('category', found.category)
          .neq('id', found.id)
          .order('published_at', { ascending: false })
          .limit(3);
        if (!cancelled) {
          setRelated(((relData as BlogPostRecord[]) || []).filter(isPostLive));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <div className="h-80 animate-pulse rounded-lg border border-blue-200 bg-white" />
      </main>
    );
  }

  if (!post) {
    return <NotFoundPage />;
  }

  const siteUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL) ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const articleUrl = post.canonical_url || `${siteUrl.replace(/\/+$/, '')}/blog/${post.slug}`;
  const coverSrc = sanitizeImageSrc(post.cover_image_url);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.seo_title || post.meta_title || post.title,
    description: post.meta_description || post.excerpt || undefined,
    image: coverSrc || undefined,
    datePublished: post.published_at || post.created_at,
    dateModified: post.updated_at,
    author: {
      '@type': 'Person',
      name: post.author_name || 'PMJobsUK Editorial',
    },
    publisher: {
      '@type': 'Organization',
      name: 'PMJobsUK',
    },
  };

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(articleUrl);
      setCopied(true);
      showToast('Article link copied.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Could not copy link automatically.', 'error');
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
      <PageMeta
        title={post.seo_title || post.meta_title || post.title}
        description={post.meta_description || post.excerpt || undefined}
        ogImage={coverSrc || undefined}
        canonicalPath={`/blog/${post.slug}`}
      />
      <Helmet>
        {post.canonical_url && <link rel="canonical" href={post.canonical_url} />}
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <Link
        to="/blog"
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to PM Career Blog
      </Link>

      <article className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        {coverSrc && (
          <img
            src={coverSrc}
            alt={post.title}
            className="max-h-96 w-full border-b border-blue-100 object-cover"
          />
        )}

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-teal-700">
            <span>{post.category}</span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1 font-normal text-slate-600">
              <Clock className="h-3.5 w-3.5" />
              {post.reading_minutes || 1} min read
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1 font-normal text-slate-600">
              <User className="h-3.5 w-3.5" />
              {post.author_name || 'PMJobsUK Editorial'}
            </span>
            {post.published_at && (
              <>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 font-normal text-slate-600">
                  <Calendar className="h-3.5 w-3.5" />
                  {new Date(post.published_at).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </>
            )}
          </div>

          <h1 className="mt-3 text-2xl font-bold text-blue-950 sm:text-3xl">{post.title}</h1>
          {post.excerpt && (
            <p className="mt-3 border-b border-blue-100 pb-5 text-sm leading-relaxed text-slate-600">
              {post.excerpt}
            </p>
          )}

          <div className="mt-6">
            <SafeMarkdown markdown={post.body_markdown} toolsMap={toolsMap} />
          </div>

          {/* Tags & Share */}
          <div className="mt-8 flex flex-col justify-between gap-4 border-t border-blue-100 pt-5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-1.5">
              {(post.tags || []).map((t) => (
                <Link
                  key={t}
                  to={`/blog/tag/${encodeURIComponent(t)}`}
                  className="rounded border border-blue-200 bg-blue-50/50 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-100"
                >
                  #{t}
                </Link>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Share2 className="h-3.5 w-3.5" />
                Share:
              </span>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 font-semibold text-blue-900 hover:bg-blue-50"
              >
                {copied ? <Check className="h-3 w-3 text-teal-700" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(articleUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded border border-blue-200 px-2.5 py-1 font-semibold text-blue-900 hover:bg-blue-50"
              >
                LinkedIn
              </a>
              <a
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(post.title)}&url=${encodeURIComponent(articleUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded border border-blue-200 px-2.5 py-1 font-semibold text-blue-900 hover:bg-blue-50"
              >
                X
              </a>
            </div>
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-base font-bold text-blue-950">Related UK PM Articles</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {related.map((r) => (
              <Link
                key={r.id}
                to={`/blog/${r.slug}`}
                className="rounded-lg border border-blue-200 bg-white p-4 transition-colors hover:border-blue-900"
              >
                <p className="text-[11px] font-semibold text-teal-700">{r.category}</p>
                <h3 className="mt-1 text-sm font-bold text-blue-950">{r.title}</h3>
                <p className="mt-2 text-[11px] text-slate-500">{r.reading_minutes || 1} min read</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

export function ToolsHubPage() {
  const { user } = useAuth();
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('is_enabled', true)
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        setTools((data as ToolRegistryItem[]) || []);
        setLoading(false);
      });
  }, []);

  const publicTools = tools.filter((t) => t.audience === 'public' || t.audience === 'both');
  const candidateTools = tools.filter((t) => t.audience === 'candidate');

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <PageMeta
        title="Free UK PM Career Tools"
        description="Salary checker, UK day-rate and IR35 calculator, certification explorer, CV optimiser, and interview prep."
        canonicalPath="/tools"
      />
      <div className="mb-8 rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">Career Resources</p>
        <h1 className="mt-1 text-2xl font-bold text-white">UK PM Career Toolkit</h1>
        <p className="mt-1.5 text-sm text-blue-100">
          Practical UK salary benchmarks, IR35 day-rate estimates, certification guides, and CV tools.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-lg border border-blue-200 bg-white" />
          ))}
        </div>
      ) : tools.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="Career tools will appear here once enabled"
          description="Public tools from the tools registry are displayed here once schema additions are applied."
        />
      ) : (
        <div className="space-y-10">
          {publicTools.length > 0 && (
            <section>
              <h2 className="mb-4 text-base font-bold text-blue-950">Public UK PM Tools</h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {publicTools.map((tool) => (
                  <Link
                    key={tool.id}
                    to={`/tools/${tool.slug}`}
                    className="flex flex-col justify-between rounded-lg border border-blue-200 bg-white p-6 transition-colors hover:border-blue-900"
                  >
                    <div>
                      <h3 className="text-base font-semibold text-blue-950">{tool.name}</h3>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">{tool.description}</p>
                    </div>
                    <p className="mt-4 text-xs font-semibold text-teal-700">Open tool →</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {candidateTools.length > 0 && (
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-blue-950">Candidate Workspace Tools</h2>
                {!user && (
                  <Link to="/register" className="text-xs font-semibold text-teal-700 hover:underline">
                    Create free candidate account →
                  </Link>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {candidateTools.map((tool) => (
                  <Link
                    key={tool.id}
                    to={`/tools/${tool.slug}`}
                    className="flex flex-col justify-between rounded-lg border border-blue-200 bg-white p-6 transition-colors hover:border-blue-900"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-blue-950">{tool.name}</h3>
                        {tool.requires_login && !user && <Lock className="h-3.5 w-3.5 text-slate-400" />}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">{tool.description}</p>
                    </div>
                    <p className="mt-4 text-xs font-semibold text-blue-900">
                      {tool.requires_login && !user ? 'Sign in to use →' : 'Launch tool →'}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}

export function ToolDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const [tool, setTool] = useState<ToolRegistryItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('slug', slug.toLowerCase())
      .eq('is_enabled', true)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          setTool((data as ToolRegistryItem | null) || null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <div className="h-56 animate-pulse rounded-lg border border-blue-200 bg-white" />
      </main>
    );
  }

  if (!tool) {
    return <NotFoundPage />;
  }

  const gated = (tool.requires_login || tool.audience === 'candidate') && !user;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
      <PageMeta title={tool.name} description={tool.description} canonicalPath={`/tools/${tool.slug}`} />

      <Link
        to="/tools"
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All UK PM Tools
      </Link>

      <div className="mb-6 rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">PMJobsUK Career Toolkit</p>
        <h1 className="mt-1 text-2xl font-bold text-white">{tool.name}</h1>
        <p className="mt-1.5 text-sm text-blue-100">{tool.description}</p>
      </div>

      {gated ? (
        <div className="rounded-lg border border-blue-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-900">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-blue-950">Free Candidate Account Required</h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
            Sign in or create a free UK candidate account to save your results and use {tool.name}.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to={`/login?next=${encodeURIComponent(`/tools/${tool.slug}`)}`}
              className="rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Sign in
            </Link>
            <Link
              to={`/register?next=${encodeURIComponent(`/tools/${tool.slug}`)}`}
              className="rounded-md border border-blue-200 bg-white px-5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              Create free account
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-blue-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-bold text-blue-950">{tool.name} Workspace</h2>
              <p className="mt-1 text-xs text-slate-600">
                Interactive UK data modules for this tool are activated in the Career Toolkit release.
              </p>
            </div>
            {tool.route_path && tool.route_path.startsWith('/dashboard') ? (
              <Link
                to={tool.route_path}
                className="inline-flex items-center justify-center rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Open in Candidate Dashboard
              </Link>
            ) : (
              <Link
                to="/jobs"
                className="inline-flex items-center justify-center rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
              >
                Browse UK PM Jobs
              </Link>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
