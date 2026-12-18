import { useEffect, useState, type ChangeEvent } from 'react';
import { Image as ImageIcon, Search, Upload } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { MediaAssetRecord } from '../../../lib/supabase/types';

interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAssetRecord) => void;
  title?: string;
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  title = 'Select or upload image',
}: MediaPickerModalProps) {
  const { showToast } = useToast();
  const [assets, setAssets] = useState<MediaAssetRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [altText, setAltText] = useState('');

  async function fetchAssets(queryText = search) {
    if (!isSupabaseClientConfigured()) return;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-media', {
      body: { action: 'list', search: queryText },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Unable to load media library.', 'error');
    } else {
      setAssets((data?.assets as MediaAssetRecord[]) || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (open) {
      void fetchAssets('');
    }
  }, [open]);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showToast('Image must be 2MB or smaller.', 'error');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Only JPG, PNG, and WebP images are supported.', 'error');
      return;
    }

    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image.'));
        reader.readAsDataURL(file);
      });

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('admin-media', {
        body: {
          action: 'upload',
          fileName: file.name,
          altText: altText.trim() || file.name.replace(/\.[^.]+$/, ''),
          base64Data,
        },
      });

      if (error || data?.error || !data?.asset) {
        showToast(data?.error || error?.message || 'Upload failed.', 'error');
      } else {
        const created = data.asset as MediaAssetRecord;
        setAssets((prev) => [created, ...prev]);
        setAltText('');
        showToast('Image uploaded and ready to insert.', 'success');
        onSelect(created);
        onClose();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle="Pick an existing image from site-media or upload a JPG, PNG, or WebP (max 2MB)."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Upload bar */}
        <div className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="Optional alt text for new upload..."
            className="flex-1 rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-900 focus:outline-none"
          />
          <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? 'Uploading...' : 'Upload Image'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        {/* Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchAssets(search);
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
              className="w-full rounded-md border border-blue-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-900 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
          >
            Search
          </button>
        </form>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-md border border-blue-100 bg-blue-50/40" />
            ))}
          </div>
        ) : assets.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-blue-100 py-10 text-center">
            <ImageIcon className="h-8 w-8 text-blue-300" />
            <p className="mt-2 text-xs font-medium text-slate-600">No images uploaded yet.</p>
          </div>
        ) : (
          <div className="grid max-h-80 grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-4">
            {assets.map((asset) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => {
                  onSelect(asset);
                  onClose();
                }}
                className="group overflow-hidden rounded-md border border-blue-200 bg-white text-left transition-colors hover:border-teal-600"
              >
                <div className="aspect-video w-full overflow-hidden bg-slate-100">
                  <img
                    src={asset.public_url}
                    alt={asset.alt_text || asset.file_name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-2">
                  <p className="truncate text-[11px] font-semibold text-blue-950">{asset.file_name}</p>
                  <p className="truncate text-[10px] text-slate-500">{asset.alt_text || 'No alt text'}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
