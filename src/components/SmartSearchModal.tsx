import React, { useRef, useState } from 'react';
import {
  FileAudio,
  Image as ImageIcon,
  Mic,
  Search,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/format';

export interface SmartMatchItem {
  id: string;
  type: 'Student' | 'Teacher' | 'Notice' | 'Receipt' | 'FeeHead' | 'Subject' | 'Discount';
  title: string;
  subtitle: string;
  badge: string;
  score: number;
  matchPercent: number;
  targetSection: string;
  subTab?: string;
  entityId?: string;
}

interface SmartSearchModalProps {
  open: boolean;
  token: string;
  initialQuery?: string;
  onClose: () => void;
  onSelectMatch: (match: SmartMatchItem) => void;
}

export const SmartSearchModal: React.FC<SmartSearchModalProps> = ({
  open,
  token,
  initialQuery = '',
  onClose,
  onSelectMatch,
}) => {
  const [queryText, setQueryText] = useState(initialQuery);
  const [scope, setScope] = useState<'all' | 'students' | 'staff' | 'fees' | 'notices'>('all');
  const [mediaFileName, setMediaFileName] = useState('');
  const [mediaBase64, setMediaBase64] = useState('');
  const [mediaMimeType, setMediaMimeType] = useState('');
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');

  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState<SmartMatchItem[]>([]);
  const [metaInfo, setMetaInfo] = useState<{ model: string; totalIndexed: number } | null>(null);

  if (!open) return null;

  const clearMedia = () => {
    setMediaFileName('');
    setMediaBase64('');
    setMediaMimeType('');
    if (mediaPreviewUrl && mediaPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(mediaPreviewUrl);
    }
    setMediaPreviewUrl('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.size > 10 * 1024 * 1024) {
      setError('Attachment size must be 10 MB or smaller.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setMediaFileName(file.name);
      setMediaBase64(base64);
      setMediaMimeType(file.type || (file.name.endsWith('.mp3') ? 'audio/mpeg' : 'image/png'));
      setMediaPreviewUrl(file.type.startsWith('image/') ? dataUrl : '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const toggleRecording = async () => {
    setError('');
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          setMediaFileName(`voice-query.${mimeType.includes('webm') ? 'webm' : 'ogg'}`);
          setMediaBase64(base64);
          setMediaMimeType(mimeType);
          setMediaPreviewUrl('');
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone access was denied or unavailable on this browser. You can upload an audio file instead.');
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim() && !mediaBase64) {
      setError('Enter a search query, upload an image, or attach/record an audio clip.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        model: string;
        totalIndexed: number;
        matches: SmartMatchItem[];
      }>(
        '/api/smart-search',
        {
          method: 'POST',
          body: JSON.stringify({
            queryText: queryText.trim() || undefined,
            mediaBase64: mediaBase64 || undefined,
            mediaMimeType: mediaMimeType || undefined,
            scope,
            topK: 10,
          }),
        },
        token
      );
      setMatches(res.matches || []);
      setMetaInfo({ model: res.model, totalIndexed: res.totalIndexed });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Smart search request failed.');
      setMatches([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Smart Search &amp; Multimodal Match
              </h3>
              <p className="text-[11px] text-slate-500">
                Semantic &amp; multimodal similarity matching (text, image, audio) via Gemini Embeddings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            aria-label="Close Smart Search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSearch} className="p-5 space-y-4 border-b border-slate-200">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All Records' },
                { id: 'students', label: 'Students' },
                { id: 'staff', label: 'Staff & Teachers' },
                { id: 'fees', label: 'Receipts & Discounts' },
                { id: 'notices', label: 'Notices & Subjects' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  scope === tab.id
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder='Try "girl in Class VIII with pending fee", "math teacher", or attach an image / voice clip...'
              className="w-full pl-9 pr-3 py-2.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5 text-blue-700" />
                <span>Attach Image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-700" />
                <span>Attach Audio</span>
                <input
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/webm,audio/ogg,audio/mp4"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={toggleRecording}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  recording
                    ? 'border-red-500 bg-red-50 text-red-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-amber-600" />}
                <span>{recording ? 'Stop Recording' : 'Voice Query'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || recording}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{loading ? 'Matching...' : 'Find Matches'}</span>
            </button>
          </div>

          {mediaBase64 && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                {mediaPreviewUrl ? (
                  <img src={mediaPreviewUrl} alt="Attachment preview" className="w-9 h-9 rounded object-cover border border-slate-200" />
                ) : (
                  <FileAudio className="w-5 h-5 text-blue-700 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-800 truncate">{mediaFileName}</div>
                  <div className="text-[11px] text-slate-500">{mediaMimeType}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearMedia}
                className="text-xs text-red-600 hover:underline font-medium shrink-0"
              >
                Remove
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}
        </form>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {metaInfo && (
            <div className="flex items-center justify-between text-[11px] text-slate-500 px-1 pb-1">
              <span>
                Ranked top {matches.length} of {metaInfo.totalIndexed} ERP records by cosine similarity
              </span>
              <span className="font-mono">{metaInfo.model}</span>
            </div>
          )}

          {!loading && matches.length === 0 && !error && (
            <div className="py-10 text-center text-xs text-slate-400">
              Enter a natural-language question, photo, or voice query above to match across students, staff, fee receipts, discounts, and notices.
            </div>
          )}

          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMatch(m)}
              className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold uppercase tracking-wide">
                    {m.badge}
                  </span>
                  <span className="text-xs font-bold text-slate-900 truncate">{m.title}</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">{m.subtitle}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs font-mono font-bold text-blue-700">{m.matchPercent}%</div>
                <div className="text-[10px] text-slate-400 font-mono">cos {m.score.toFixed(2)}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
