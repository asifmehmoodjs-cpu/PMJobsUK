import { useEffect, useState, type ChangeEvent } from 'react';
import { Copy, Image as ImageIcon, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { MediaAssetRecord } from '../../../lib/supabase/types';

export function AdminMediaView() {
  const { showToast } = useToast();
  const [assets, setAssets] = useState<MediaAssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [altInput, setAltInput] = useState('');
  const [uploading, setUploading] = useState(false);

  const [editTarget, setEditTarget] = useState<MediaAssetRecord | null>(null);
  const [editAlt, setEditAlt] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<MediaAssetRecord | null>(null);
  const [usageList, setUsageList] = useState<Array<{ type: string; title: string; slug: string }>>([]);
  const [checkingUsage, setCheckingUsage] = useState(false);

  async function loadAssets(queryText = search) {
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-media', {
      body: { action: 'list', search: queryText },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to load media library.', 'error');
    } else {
      setAssets((data?.assets as MediaAssetRecord[]) || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadAssets('');
  }, []);

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showToast('Image exceeds 2MB limit.', 'error');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Only JPG, PNG, and WebP images are permitted.', 'error');
      return;
    }

    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('admin-media', {
        body: {
          action: 'upload',
          fileName: file.name,
          altText: altInput.trim() || file.name.replace(/\.[^.]+$/, ''),
          base64Data,
        },
      });
      if (error || data?.error || !data?.asset) {
        showToast(data?.error || error?.message || 'Upload failed.', 'error');
      } else {
        setAltInput('');
        showToast('Image uploaded to site-media.', 'success');
        void loadAssets(search);
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveAlt() {
    if (!editTarget) return;
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-media', {
      body: { action: 'update_alt', id: editTarget.id, altText: editAlt.trim() },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to update alt text.', 'error');
    } else {
      showToast('Alt text updated.', 'success');
      setEditTarget(null);
      void loadAssets(search);
    }
  }

  async function requestDelete(asset: MediaAssetRecord) {
    setDeleteTarget(asset);
    setUsageList([]);
    setCheckingUsage(true);
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase.functions.invoke('admin-media', {
      body: { action: 'check_usage', id: asset.id },
    });
    setUsageList((data?.usedIn as Array<{ type: string; title: string; slug: string }>) || []);
    setCheckingUsage(false);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-media', {
      body: { action: 'delete', id: deleteTarget.id },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to delete asset.', 'error');
    } else {
      showToast('Image deleted from storage.', 'success');
      setDeleteTarget(null);
      void loadAssets(search);
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Public image URL copied.', 'success');
    } catch {
      showToast('Could not copy URL automatically.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-blue-950">Media Library</h1>
        <p className="mt-0.5 text-xs text-slate-600">
          Upload verified JPG, PNG, and WebP assets (max 2MB) for CMS pages, blog articles, and OpenGraph tags.
        </p>
      </div>

      {/* Upload + Search */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-blue-200 bg-white p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={altInput}
            onChange={(e) => setAltInput(e.target.value)}
            placeholder="Alt text for new upload..."
            className="flex-1 rounded-md border border-blue-200 px-3 py-2 text-xs"
          />
          <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? 'Uploading...' : 'Upload Image'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={handleUpload}
              className="hidden"
            />
          </label>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadAssets(search);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename or alt text..."
              className="w-full rounded-md border border-blue-200 py-2 pr-3 pl-8 text-xs"
            />
          </div>
          <button
            type="submit"
            className="rounded-md border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
          >
            Search
          </button>
        </form>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-lg border border-blue-200 bg-white" />
          ))}
        </div>
      ) : assets.length === 0 ? (
        <div className="rounded-lg border border-blue-200 bg-white">
          <EmptyState
            icon={ImageIcon}
            title="No images in site-media"
            description="Upload JPG, PNG, or WebP images up to 2MB to use across CMS pages and blog posts."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="flex flex-col overflow-hidden rounded-lg border border-blue-200 bg-white"
            >
              <div className="aspect-video w-full overflow-hidden bg-slate-100">
                <img
                  src={asset.public_url}
                  alt={asset.alt_text || asset.file_name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-3.5">
                <div>
                  <p className="truncate text-xs font-bold text-blue-950">{asset.file_name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-600">
                    {asset.alt_text || 'No alt text set'}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {Math.max(1, Math.round(asset.size_bytes / 1024))} KB · {asset.mime_type.replace('image/', '').toUpperCase()}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-blue-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => void copyUrl(asset.public_url)}
                    className="inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
                  >
                    <Copy className="h-3 w-3" />
                    Copy URL
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditTarget(asset);
                        setEditAlt(asset.alt_text || '');
                      }}
                      className="rounded border border-blue-200 p-1 text-blue-900 hover:bg-blue-50"
                      title="Edit alt text"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void requestDelete(asset)}
                      className="rounded border border-red-200 p-1 text-red-700 hover:bg-red-50"
                      title="Delete asset"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Alt Text Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit Image Alt Text"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAlt()}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Save Alt Text
            </button>
          </>
        }
      >
        <FormField label="Descriptive Alt Text">
          <input
            type="text"
            value={editAlt}
            onChange={(e) => setEditAlt(e.target.value)}
            className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
          />
        </FormField>
      </Modal>

      {/* Delete Usage Warning Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Media Asset"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              Delete Permanently
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-slate-700">
          <p>
            Confirm deletion of <strong>{deleteTarget?.file_name}</strong> from Supabase Storage.
          </p>
          {checkingUsage ? (
            <p className="text-slate-500">Checking usage across CMS pages and blog posts...</p>
          ) : usageList.length > 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <p className="font-semibold">
                Warning: this image is currently referenced in {usageList.length} item(s):
              </p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                {usageList.map((u, idx) => (
                  <li key={idx}>
                    <span className="uppercase text-[10px] font-bold">{u.type}:</span> {u.title} (/{u.slug})
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-slate-500">No active references detected in CMS pages or blog posts.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}
