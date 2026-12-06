import { useState, type FormEvent } from 'react';
import { Globe, Loader2, Search, X } from 'lucide-react';
import { isSafeDroppedImageUrl } from '../lib/mediaParser';

interface WebImageResult {
  title: string;
  url: string;
  thumbUrl: string;
}

interface WebImageSearchModalProps {
  open: boolean;
  onClose: () => void;
  onPickImage: (url: string, title: string) => void;
}

const QUICK_TOPICS = ['Plant cell', 'Solar system', 'Thailand map', 'Microscope', 'Triangle geometry', 'Water cycle'];

export function WebImageSearchModal({
  open,
  onClose,
  onPickImage,
}: WebImageSearchModalProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<WebImageResult[]>([]);

  if (!open) return null;

  const runSearch = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=600&format=json&origin=*&gsrsearch=${encodeURIComponent(q)}`;
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string }>;
            }
          >;
        };
      };
      const pages = Object.values(json.query?.pages ?? {});
      const list: WebImageResult[] = [];
      for (const p of pages) {
        const info = p.imageinfo?.[0];
        if (!info?.url || !info.mime?.startsWith('image/')) continue;
        if (info.mime === 'image/svg+xml') continue;
        const pickUrl = info.thumburl && isSafeDroppedImageUrl(info.thumburl) ? info.thumburl : info.url;
        if (!isSafeDroppedImageUrl(pickUrl)) continue;
        list.push({
          title: (p.title ?? 'ภาพจากเว็บ').replace(/^File:/i, '').slice(0, 60),
          url: pickUrl,
          thumbUrl: pickUrl,
        });
      }
      setResults(list);
      if (list.length === 0) {
        setError('ไม่พบรูปภาพที่ตรงกับคำค้น (ลองใช้คำภาษาอังกฤษสั้นๆ เช่น Solar system)');
      }
    } catch {
      setError('ไม่สามารถเชื่อมต่อคลังภาพ Wikimedia Commons ได้ในขณะนี้');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl border border-cyan-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
            <Globe className="h-4 w-4" />
            <span>ค้นหารูปภาพความรู้จากเว็บ (Wikimedia Commons)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mb-2.5 flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="พิมพ์คำค้นหาภาพ เช่น Plant cell, Newton, Volcano..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            ค้นหา
          </button>
        </form>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {QUICK_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => {
                setQuery(topic);
                void runSearch(topic);
              }}
              className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300 hover:border-cyan-400 hover:text-cyan-200"
            >
              {topic}
            </button>
          ))}
        </div>

        {error && <div className="mb-2 rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{error}</div>}

        <div className="grid min-h-[12rem] flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
          {results.map((r) => (
            <button
              key={r.url}
              type="button"
              onClick={() => {
                onPickImage(r.url, r.title);
                onClose();
              }}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-left transition hover:border-cyan-400"
            >
              <div className="aspect-video w-full overflow-hidden bg-slate-900">
                <img
                  src={r.thumbUrl}
                  alt={r.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition group-hover:scale-105"
                />
              </div>
              <div className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 group-hover:text-cyan-200">
                {r.title}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
