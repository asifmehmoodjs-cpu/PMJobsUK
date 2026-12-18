import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireRole,
} from '../_shared/auth.ts';
import { writeAdminLog } from '../_shared/admin-helpers.ts';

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

function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function estimateReadingMinutes(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed. Use POST.' }, 405);

  try {
    const { profile: actor, supabaseAdmin } = await requireRole(req, ['editor', 'admin', 'super_admin']);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const action = typeof body?.action === 'string' ? body.action : '';

    // -------------------------------------------------------------------------
    // PAGES & MENU SYNC
    // -------------------------------------------------------------------------
    if (action === 'list_pages') {
      const { data: pages, error } = await supabaseAdmin
        .from('pages')
        .select('*')
        .order('updated_at', { ascending: false });
      if (error) throw new HttpError(500, 'Failed to load pages.');
      return jsonResponse(req, { pages: pages ?? [] });
    }

    if (action === 'save_page') {
      const parsed = z
        .object({
          id: z.string().uuid().optional(),
          title: z.string().trim().min(2).max(160),
          slug: z.string().trim().min(1).max(100),
          markdown: z.string().max(120000).default(''),
          meta_title: z.string().trim().max(160).default(''),
          meta_description: z.string().trim().max(320).default(''),
          og_image_url: z.string().trim().max(500).default(''),
          noindex: z.boolean().default(false),
          template: z.enum(['default', 'full_width', 'landing']).default('default'),
          is_published: z.boolean().default(false),
          show_in_header: z.boolean().default(false),
          show_in_footer: z.boolean().default(false),
          footer_group: z.string().trim().max(60).default('Company'),
          nav_label: z.string().trim().max(80).default(''),
          nav_order: z.number().int().min(0).max(9999).default(50),
        })
        .safeParse(body?.page);

      if (!parsed.success) {
        throw new HttpError(400, `Invalid page data: ${parsed.error.issues[0]?.message || 'check fields'}`);
      }
      const p = parsed.data;
      const slug = normalizeSlug(p.slug || p.title);
      if (!slug || RESERVED_SLUGS.has(slug)) {
        throw new HttpError(400, `Slug "${slug}" is reserved or invalid. Please choose another URL slug.`);
      }

      const payload = {
        title: p.title,
        slug,
        meta_title: p.meta_title,
        meta_description: p.meta_description,
        og_image_url: p.og_image_url,
        noindex: p.noindex,
        template: p.template,
        is_published: p.is_published,
        show_in_header: p.show_in_header,
        show_in_footer: p.show_in_footer,
        footer_group: p.footer_group || 'Company',
        nav_label: p.nav_label || p.title,
        nav_order: p.nav_order,
        content: { markdown: p.markdown },
        updated_by: actor.id,
      };

      let savedPageId = p.id || '';
      if (p.id) {
        const { data, error } = await supabaseAdmin
          .from('pages')
          .update(payload)
          .eq('id', p.id)
          .select('*')
          .single();
        if (error || !data) {
          if (error?.code === '23505') throw new HttpError(409, `A page with slug "${slug}" already exists.`);
          throw new HttpError(500, 'Failed to update page.');
        }
        savedPageId = data.id;
      } else {
        const { data, error } = await supabaseAdmin
          .from('pages')
          .insert(payload)
          .select('*')
          .single();
        if (error || !data) {
          if (error?.code === '23505') throw new HttpError(409, `A page with slug "${slug}" already exists.`);
          throw new HttpError(500, 'Failed to create page.');
        }
        savedPageId = data.id;
      }

      // Sync site_menu_items: unpublishing or deleting removes menu entries cleanly
      await supabaseAdmin.from('site_menu_items').delete().eq('page_id', savedPageId);
      if (p.is_published) {
        const menuRows: Array<Record<string, unknown>> = [];
        const label = p.nav_label.trim() || p.title;
        if (p.show_in_header) {
          menuRows.push({
            label,
            page_id: savedPageId,
            url: `/p/${slug}`,
            location: 'header',
            footer_group: '',
            sort_order: p.nav_order,
            is_visible: true,
            open_in_new_tab: false,
          });
        }
        if (p.show_in_footer) {
          menuRows.push({
            label,
            page_id: savedPageId,
            url: `/p/${slug}`,
            location: 'footer',
            footer_group: p.footer_group.trim() || 'Company',
            sort_order: p.nav_order,
            is_visible: true,
            open_in_new_tab: false,
          });
        }
        if (menuRows.length > 0) {
          await supabaseAdmin.from('site_menu_items').insert(menuRows);
        }
      }

      await writeAdminLog(supabaseAdmin, actor, p.id ? 'page.update' : 'page.create', 'page', savedPageId, `${p.id ? 'Updated' : 'Created'} page "/${slug}"`);
      return jsonResponse(req, { id: savedPageId, slug });
    }

    if (action === 'delete_page') {
      const id = z.string().uuid().parse(body?.id);
      await supabaseAdmin.from('site_menu_items').delete().eq('page_id', id);
      const { error } = await supabaseAdmin.from('pages').delete().eq('id', id);
      if (error) throw new HttpError(500, 'Failed to delete page.');
      await writeAdminLog(supabaseAdmin, actor, 'page.delete', 'page', id, `Deleted page ${id} and synced menu items`);
      return jsonResponse(req, { ok: true });
    }

    // -------------------------------------------------------------------------
    // MENUS
    // -------------------------------------------------------------------------
    if (action === 'list_menus') {
      const [{ data: items, error }, { data: pages }, { data: tools }] = await Promise.all([
        supabaseAdmin
          .from('site_menu_items')
          .select('*, pages(id, title, slug, is_published)')
          .order('location')
          .order('sort_order', { ascending: true }),
        supabaseAdmin.from('pages').select('id, title, slug, is_published').eq('is_published', true).order('title'),
        supabaseAdmin.from('tools').select('id, slug, name, route_path, is_enabled').eq('is_enabled', true).order('sort_order'),
      ]);
      if (error) throw new HttpError(500, 'Failed to load site menus.');
      return jsonResponse(req, { items: items ?? [], pages: pages ?? [], tools: tools ?? [] });
    }

    if (action === 'save_menu_item') {
      const parsed = z
        .object({
          id: z.string().uuid().optional(),
          label: z.string().trim().min(1).max(80),
          page_id: z.string().uuid().nullable().optional(),
          url: z.string().trim().max(400).nullable().optional(),
          location: z.enum(['header', 'footer']),
          footer_group: z.string().trim().max(60).default('Company'),
          sort_order: z.number().int().min(0).max(9999).default(10),
          is_visible: z.boolean().default(true),
          open_in_new_tab: z.boolean().default(false),
        })
        .safeParse(body?.item);

      if (!parsed.success) throw new HttpError(400, 'Invalid menu item payload.');
      const m = parsed.data;
      const cleanUrl = (m.url || '').trim() || null;
      if (!m.page_id && !cleanUrl) {
        throw new HttpError(400, 'Provide either a linked page or a URL.');
      }
      if (cleanUrl && !cleanUrl.startsWith('/') && !cleanUrl.startsWith('https://')) {
        throw new HttpError(400, 'URL must be an internal path (/...) or start with https://');
      }

      const row = {
        label: m.label,
        page_id: m.page_id ?? null,
        url: cleanUrl,
        location: m.location,
        footer_group: m.location === 'footer' ? (m.footer_group || 'Company') : '',
        sort_order: m.sort_order,
        is_visible: m.is_visible,
        open_in_new_tab: m.open_in_new_tab,
      };

      if (m.id) {
        const { error } = await supabaseAdmin.from('site_menu_items').update(row).eq('id', m.id);
        if (error) throw new HttpError(500, 'Failed to update menu item.');
      } else {
        const { error } = await supabaseAdmin.from('site_menu_items').insert(row);
        if (error) throw new HttpError(500, 'Failed to create menu item.');
      }
      await writeAdminLog(supabaseAdmin, actor, 'menu.save', 'site_menu_items', m.id || '', `Saved ${m.location} menu link "${m.label}"`);
      return jsonResponse(req, { ok: true });
    }

    if (action === 'reorder_menus') {
      const updates = z
        .array(
          z.object({
            id: z.string().uuid(),
            sort_order: z.number().int().min(0),
          })
        )
        .min(1)
        .max(100)
        .parse(body?.updates);

      for (const u of updates) {
        await supabaseAdmin.from('site_menu_items').update({ sort_order: u.sort_order }).eq('id', u.id);
      }
      await writeAdminLog(supabaseAdmin, actor, 'menu.reorder', 'site_menu_items', '', `Reordered ${updates.length} menu item(s)`);
      return jsonResponse(req, { ok: true });
    }

    if (action === 'delete_menu_item') {
      const id = z.string().uuid().parse(body?.id);
      const { error } = await supabaseAdmin.from('site_menu_items').delete().eq('id', id);
      if (error) throw new HttpError(500, 'Failed to delete menu item.');
      await writeAdminLog(supabaseAdmin, actor, 'menu.delete', 'site_menu_items', id, `Removed menu item ${id}`);
      return jsonResponse(req, { ok: true });
    }

    // -------------------------------------------------------------------------
    // BLOG POSTS & CATEGORIES
    // -------------------------------------------------------------------------
    if (action === 'list_posts') {
      const { data: posts, error } = await supabaseAdmin
        .from('posts')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new HttpError(500, 'Failed to load blog posts.');
      return jsonResponse(req, { posts: posts ?? [] });
    }

    if (action === 'save_post') {
      const parsed = z
        .object({
          id: z.string().uuid().optional(),
          title: z.string().trim().min(3).max(180),
          slug: z.string().trim().min(1).max(120),
          excerpt: z.string().trim().max(500).default(''),
          body_markdown: z.string().max(120000).default(''),
          cover_image_url: z.string().trim().max(500).default(''),
          category: z.string().trim().min(1).max(80).default('Career Advice'),
          tags: z.array(z.string().max(50)).max(20).default([]),
          author_name: z.string().trim().min(2).max(100).default('PMJobsUK Editorial'),
          meta_title: z.string().trim().max(160).default(''),
          seo_title: z.string().trim().max(160).default(''),
          meta_description: z.string().trim().max(320).default(''),
          canonical_url: z.string().trim().max(400).default(''),
          is_featured: z.boolean().default(false),
          is_published: z.boolean().default(false),
          published_at: z.string().nullable().optional(),
        })
        .safeParse(body?.post);

      if (!parsed.success) {
        throw new HttpError(400, `Invalid post payload: ${parsed.error.issues[0]?.message || 'check fields'}`);
      }
      const d = parsed.data;
      const slug = normalizeSlug(d.slug || d.title);
      if (!slug) throw new HttpError(400, 'Invalid post slug.');

      const readingMinutes = estimateReadingMinutes(d.body_markdown);
      const publishedAt = d.is_published
        ? d.published_at || new Date().toISOString()
        : d.published_at || null;

      const row = {
        title: d.title,
        slug,
        excerpt: d.excerpt,
        body_markdown: d.body_markdown,
        cover_image_url: d.cover_image_url,
        category: d.category,
        tags: d.tags,
        reading_minutes: readingMinutes,
        author_name: d.author_name,
        meta_title: d.meta_title || d.seo_title,
        seo_title: d.seo_title || d.meta_title,
        meta_description: d.meta_description,
        canonical_url: d.canonical_url,
        is_featured: d.is_featured,
        is_published: d.is_published,
        published_at: publishedAt,
      };

      let savedId = d.id || '';
      if (d.id) {
        const { data, error } = await supabaseAdmin.from('posts').update(row).eq('id', d.id).select('id').single();
        if (error || !data) {
          if (error?.code === '23505') throw new HttpError(409, `A post with slug "${slug}" already exists.`);
          throw new HttpError(500, 'Failed to update blog post.');
        }
        savedId = data.id;
      } else {
        const { data, error } = await supabaseAdmin.from('posts').insert(row).select('id').single();
        if (error || !data) {
          if (error?.code === '23505') throw new HttpError(409, `A post with slug "${slug}" already exists.`);
          throw new HttpError(500, 'Failed to create blog post.');
        }
        savedId = data.id;
      }

      await writeAdminLog(supabaseAdmin, actor, d.id ? 'post.update' : 'post.create', 'post', savedId, `${d.id ? 'Updated' : 'Created'} post "${d.title}"`);
      return jsonResponse(req, { id: savedId, slug });
    }

    if (action === 'duplicate_post') {
      const id = z.string().uuid().parse(body?.id);
      const { data: src } = await supabaseAdmin.from('posts').select('*').eq('id', id).single();
      if (!src) throw new HttpError(404, 'Post not found.');

      const copySlug = `${src.slug}-copy-${crypto.randomUUID().slice(0, 4)}`;
      const { data: created, error } = await supabaseAdmin
        .from('posts')
        .insert({
          title: `${src.title} (Copy)`,
          slug: copySlug,
          excerpt: src.excerpt,
          body_markdown: src.body_markdown,
          cover_image_url: src.cover_image_url,
          category: src.category,
          tags: src.tags,
          reading_minutes: src.reading_minutes,
          author_name: src.author_name,
          meta_title: src.meta_title,
          seo_title: src.seo_title,
          meta_description: src.meta_description,
          canonical_url: '',
          is_featured: false,
          is_published: false,
          published_at: null,
        })
        .select('id')
        .single();
      if (error || !created) throw new HttpError(500, 'Failed to duplicate post.');
      await writeAdminLog(supabaseAdmin, actor, 'post.duplicate', 'post', created.id, `Duplicated post "${src.title}"`);
      return jsonResponse(req, { id: created.id });
    }

    if (action === 'delete_post') {
      const id = z.string().uuid().parse(body?.id);
      const { error } = await supabaseAdmin.from('posts').delete().eq('id', id);
      if (error) throw new HttpError(500, 'Failed to delete post.');
      await writeAdminLog(supabaseAdmin, actor, 'post.delete', 'post', id, `Deleted blog post ${id}`);
      return jsonResponse(req, { ok: true });
    }

    if (action === 'rename_category') {
      const parsed = z
        .object({
          fromCategory: z.string().trim().min(1).max(80),
          toCategory: z.string().trim().min(1).max(80),
        })
        .safeParse(body);
      if (!parsed.success) throw new HttpError(400, 'Invalid category names.');

      const { error } = await supabaseAdmin
        .from('posts')
        .update({ category: parsed.data.toCategory })
        .eq('category', parsed.data.fromCategory);
      if (error) throw new HttpError(500, 'Failed to rename category.');

      await writeAdminLog(
        supabaseAdmin,
        actor,
        'post.rename_category',
        'post',
        '',
        `Renamed category "${parsed.data.fromCategory}" -> "${parsed.data.toCategory}"`
      );
      return jsonResponse(req, { ok: true });
    }

    // -------------------------------------------------------------------------
    // TOOLS REGISTRY
    // -------------------------------------------------------------------------
    if (action === 'list_tools') {
      const { data: tools, error } = await supabaseAdmin
        .from('tools')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw new HttpError(500, 'Failed to load tools registry.');
      return jsonResponse(req, { tools: tools ?? [] });
    }

    if (action === 'save_tool') {
      const parsed = z
        .object({
          id: z.string().uuid(),
          name: z.string().trim().min(2).max(120),
          description: z.string().trim().max(400),
          audience: z.enum(['public', 'candidate', 'both']),
          is_enabled: z.boolean(),
          sort_order: z.number().int().min(0).max(9999),
          requires_login: z.boolean(),
        })
        .safeParse(body?.tool);
      if (!parsed.success) throw new HttpError(400, 'Invalid tool payload.');
      const t = parsed.data;
      const { error } = await supabaseAdmin
        .from('tools')
        .update({
          name: t.name,
          description: t.description,
          audience: t.audience,
          is_enabled: t.is_enabled,
          sort_order: t.sort_order,
          requires_login: t.requires_login,
        })
        .eq('id', t.id);
      if (error) throw new HttpError(500, 'Failed to update tool.');
      await writeAdminLog(supabaseAdmin, actor, 'tool.update', 'tool', t.id, `Updated tool "${t.name}" (enabled=${t.is_enabled}, audience=${t.audience})`);
      return jsonResponse(req, { ok: true });
    }

    throw new HttpError(400, `Unsupported CMS action: ${action}`);
  } catch (err) {
    if (err instanceof HttpError) return jsonResponse(req, { error: err.message }, err.status);
    return jsonResponse(req, { error: err instanceof Error ? err.message : 'Internal server error.' }, 500);
  }
});
