import {
  Check,
  Download,
  Pin,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DashboardNote, NoteColorTag } from '../types/salary';

interface NotepadPanelProps {
  notes: DashboardNote[];
  onAddNote: (note: DashboardNote) => void;
  onUpdateNote: (note: DashboardNote) => void;
  onDeleteNote: (id: string) => void;
  onNotify: (msg: string) => void;
  compact?: boolean;
}

const STICKY_THEMES: Record<
  NoteColorTag,
  {
    bg: string;
    border: string;
    tape: string;
    swatch: string;
    label: string;
    ink: string;
    muted: string;
    corner: string;
  }
> = {
  amber: {
    bg: 'bg-[#fef08a]',
    border: 'border-[#eab308]/40',
    tape: 'bg-[#facc15]/55',
    swatch: 'bg-[#facc15]',
    label: 'Yellow',
    ink: 'text-[#292507]',
    muted: 'text-[#5c5313]',
    corner: 'border-b-[#eab308]/35',
  },
  lime: {
    bg: 'bg-[#d9f99d]',
    border: 'border-[#84cc16]/40',
    tape: 'bg-[#a3e635]/55',
    swatch: 'bg-[#a3e635]',
    label: 'Lime',
    ink: 'text-[#182909]',
    muted: 'text-[#3a5c17]',
    corner: 'border-b-[#84cc16]/35',
  },
  blue: {
    bg: 'bg-[#bae6fd]',
    border: 'border-[#0ea5e9]/35',
    tape: 'bg-[#38bdf8]/45',
    swatch: 'bg-[#38bdf8]',
    label: 'Sky',
    ink: 'text-[#0c273b]',
    muted: 'text-[#1e4d6e]',
    corner: 'border-b-[#0ea5e9]/35',
  },
  rose: {
    bg: 'bg-[#fecdd3]',
    border: 'border-[#f43f5e]/35',
    tape: 'bg-[#fb7185]/45',
    swatch: 'bg-[#fb7185]',
    label: 'Rose',
    ink: 'text-[#3b0b18]',
    muted: 'text-[#732338]',
    corner: 'border-b-[#f43f5e]/35',
  },
  violet: {
    bg: 'bg-[#ddd6fe]',
    border: 'border-[#8b5cf6]/35',
    tape: 'bg-[#a78bfa]/45',
    swatch: 'bg-[#a78bfa]',
    label: 'Lavender',
    ink: 'text-[#211245]',
    muted: 'text-[#48327a]',
    corner: 'border-b-[#8b5cf6]/35',
  },
  default: {
    bg: 'bg-[#ffedd5]',
    border: 'border-[#f97316]/35',
    tape: 'bg-[#fb923c]/45',
    swatch: 'bg-[#fb923c]',
    label: 'Peach',
    ink: 'text-[#3b1905]',
    muted: 'text-[#783813]',
    corner: 'border-b-[#f97316]/35',
  },
};

const COLOR_ORDER: NoteColorTag[] = ['amber', 'lime', 'blue', 'rose', 'violet', 'default'];

const TAG_OPTIONS = [
  'General',
  'EB Bills',
  'Staff Salary',
  'Workers Salary',
  'Turnover',
  'Suppliers',
  'Canteen',
  'Festival',
  'Diary & Gifts',
];

const ROTATION_CLASSES = [
  'sm:-rotate-1',
  'sm:rotate-[0.8deg]',
  'sm:-rotate-[0.6deg]',
  'sm:rotate-1',
  'sm:-rotate-[0.9deg]',
  'sm:rotate-[0.5deg]',
];

function formatNoteTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function NotepadPanel({
  notes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onNotify,
  compact = false,
}: NotepadPanelProps) {
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState<string>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const availableTags = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const n of notes) if (n.tag) set.add(n.tag);
    return Array.from(set);
  }, [notes]);

  const sortedNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (tagFilter !== 'All' && n.tag !== tagFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.tag.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notes, search, tagFilter]);

  const handleAddSticky = (color: NoteColorTag = 'amber') => {
    const next: DashboardNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: '',
      content: '',
      tag: tagFilter !== 'All' ? tagFilter : 'General',
      color,
      pinned: false,
      updatedAt: new Date().toISOString(),
    };
    onAddNote(next);
    onNotify(`Added ${STICKY_THEMES[color].label.toLowerCase()} sticky note.`);
  };

  const handleExportTxt = (note: DashboardNote) => {
    const body = `${note.title || 'Sticky Note'}\nTag: ${note.tag}\nUpdated: ${formatNoteTime(note.updatedAt)}\n\n${note.content}`;
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title || 'sticky_note').replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setCopiedId(note.id);
    window.setTimeout(() => setCopiedId(null), 1500);
    onNotify(`Downloaded ${(note.title || 'sticky_note')}.txt`);
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Sticky Board Toolbar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#0f1e36] dark:text-white mr-1">
              New Sticky:
            </span>
            {COLOR_ORDER.map((cKey) => {
              const t = STICKY_THEMES[cKey];
              return (
                <button
                  key={cKey}
                  type="button"
                  onClick={() => handleAddSticky(cKey)}
                  title={`Add ${t.label} sticky note`}
                  aria-label={`Add ${t.label} sticky note`}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border border-black/15 shadow-xs transition-transform hover:-translate-y-0.5 hover:scale-110 ${t.swatch}`}
                >
                  <Plus className="h-3.5 w-3.5 text-slate-900/80 stroke-[2.5]" aria-hidden="true" />
                </button>
              );
            })}
            <span className="ml-1 rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300">
              {notes.length} note{notes.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className={`relative ${compact ? 'w-full' : 'w-full sm:w-64'}`}>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sticky notes..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-[#0f1e36] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        {!compact && availableTags.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
            {availableTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tag)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  tagFilter === tag
                    ? 'bg-[#0f1e36] text-[#c4f934]'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tactile Sticky Pinboard Wall */}
      <div
        className={`relative rounded-3xl border border-slate-200/80 dark:border-slate-800 ${
          compact ? 'bg-[#f1ede4] p-3.5 dark:bg-slate-900/70' : 'bg-[#f1ede4] p-5 sm:p-7 dark:bg-slate-900/70'
        }`}
        style={{
          backgroundImage:
            'radial-gradient(rgba(15, 30, 54, 0.08) 1.2px, transparent 1.2px)',
          backgroundSize: '20px 20px',
        }}
      >
        {sortedNotes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300/90 bg-white/75 px-6 py-14 text-center backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/60">
            <div className="flex items-center gap-2">
              <span className="h-10 w-10 -rotate-6 rounded-md bg-[#fef08a] shadow-md ring-1 ring-[#eab308]/30 flex items-center justify-center">
                <StickyNote className="h-5 w-5 text-[#292507]" aria-hidden="true" />
              </span>
              <span className="h-10 w-10 rotate-3 rounded-md bg-[#d9f99d] shadow-md ring-1 ring-[#84cc16]/30 flex items-center justify-center">
                <Pin className="h-5 w-5 text-[#182909]" aria-hidden="true" />
              </span>
              <span className="h-10 w-10 rotate-6 rounded-md bg-[#bae6fd] shadow-md ring-1 ring-[#0ea5e9]/30 flex items-center justify-center">
                <Plus className="h-5 w-5 text-[#0c273b]" aria-hidden="true" />
              </span>
            </div>
            <h3 className="mt-5 text-base font-bold text-[#0f1e36] dark:text-white">
              Your Sticky Note Wall is Empty
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-600 dark:text-slate-400">
              Pin quick reminders for EB bills, staff & worker salaries, turnover checks, supplier quotes, or festival gifts. Click any color above or below to stick your first note.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handleAddSticky('amber')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#fef08a] px-4 py-2 text-xs font-bold text-[#292507] shadow-sm ring-1 ring-[#eab308]/50 hover:brightness-95"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Yellow Sticky</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddSticky('lime')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#d9f99d] px-4 py-2 text-xs font-bold text-[#182909] shadow-sm ring-1 ring-[#84cc16]/50 hover:brightness-95"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Lime Sticky</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddSticky('blue')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#bae6fd] px-4 py-2 text-xs font-bold text-[#0c273b] shadow-sm ring-1 ring-[#0ea5e9]/50 hover:brightness-95"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Sky Sticky</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            className={
              compact
                ? 'grid grid-cols-1 gap-4'
                : 'grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            }
          >
            {sortedNotes.map((note, idx) => {
              const theme = STICKY_THEMES[note.color] ?? STICKY_THEMES.amber;
              const rotation = compact
                ? ''
                : note.pinned
                ? 'sm:rotate-0'
                : ROTATION_CLASSES[idx % ROTATION_CLASSES.length];

              return (
                <article
                  key={note.id}
                  className={`group relative flex min-h-[220px] flex-col rounded-sm border p-4 pt-6 shadow-[0_8px_18px_-6px_rgba(15,30,54,0.22)] transition-all duration-200 hover:z-10 hover:-translate-y-1 hover:rotate-0 hover:shadow-[0_14px_26px_-8px_rgba(15,30,54,0.3)] ${theme.bg} ${theme.border} ${rotation}`}
                >
                  {/* Translucent Top Adhesive Tape Strip */}
                  <div
                    className={`pointer-events-none absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 -rotate-1 rounded-[2px] shadow-xs backdrop-blur-[1px] ${theme.tape}`}
                    aria-hidden="true"
                  />

                  {/* Pin badge + Actions row */}
                  <div className="flex items-center justify-between gap-2 pb-2">
                    <select
                      value={note.tag}
                      onChange={(e) =>
                        onUpdateNote({
                          ...note,
                          tag: e.target.value,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      aria-label="Sticky note tag"
                      className={`rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide focus:outline-none ${theme.ink}`}
                    >
                      {TAG_OPTIONS.map((t) => (
                        <option key={t} value={t} className="text-slate-900 bg-white">
                          {t}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNote({
                            ...note,
                            pinned: !note.pinned,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        title={note.pinned ? 'Unpin note' : 'Pin note to top'}
                        aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                        className={`rounded p-1 transition-colors ${
                          note.pinned
                            ? 'bg-slate-900 text-[#fef08a]'
                            : `${theme.muted} hover:bg-black/10`
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportTxt(note)}
                        title="Download as .txt"
                        aria-label="Download note as text"
                        className={`rounded p-1 hover:bg-black/10 ${theme.muted}`}
                      >
                        {copiedId === note.id ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onDeleteNote(note.id);
                          onNotify('Removed sticky note.');
                        }}
                        title="Delete sticky note"
                        aria-label="Delete sticky note"
                        className={`rounded p-1 hover:bg-red-500/20 hover:text-red-900 ${theme.muted}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Direct Inline Editable Title */}
                  <input
                    type="text"
                    value={note.title}
                    onChange={(e) =>
                      onUpdateNote({
                        ...note,
                        title: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="Write title..."
                    className={`w-full border-b border-black/10 bg-transparent pb-1.5 text-sm font-extrabold tracking-tight placeholder:opacity-50 focus:border-black/30 focus:outline-none ${theme.ink}`}
                  />

                  {/* Direct Inline Editable Body */}
                  <textarea
                    value={note.content}
                    onChange={(e) =>
                      onUpdateNote({
                        ...note,
                        content: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="Jot your note here..."
                    rows={compact ? 4 : 6}
                    className={`mt-2 w-full flex-1 resize-none bg-transparent text-xs leading-relaxed placeholder:opacity-50 focus:outline-none ${theme.ink}`}
                  />

                  {/* Bottom Swatches + Timestamp */}
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/10 pt-2">
                    <div className="flex items-center gap-1">
                      {COLOR_ORDER.map((cKey) => (
                        <button
                          key={cKey}
                          type="button"
                          onClick={() =>
                            onUpdateNote({
                              ...note,
                              color: cKey,
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          aria-label={`Change note color to ${STICKY_THEMES[cKey].label}`}
                          className={`h-3.5 w-3.5 rounded-full border border-black/20 ${STICKY_THEMES[cKey].swatch} ${
                            note.color === cKey ? 'ring-1 ring-slate-900 ring-offset-1' : 'opacity-70 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>

                    <span className={`font-mono text-[10px] tabular-nums ${theme.muted}`}>
                      {formatNoteTime(note.updatedAt)}
                    </span>
                  </div>

                  {/* Subtle folded corner effect */}
                  <div
                    className={`pointer-events-none absolute bottom-0 right-0 h-0 w-0 border-l-[12px] border-l-transparent border-b-[12px] ${theme.corner}`}
                    aria-hidden="true"
                  />
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface QuickNotepadDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notes: DashboardNote[];
  onAddNote: (note: DashboardNote) => void;
  onUpdateNote: (note: DashboardNote) => void;
  onDeleteNote: (id: string) => void;
  onNotify: (msg: string) => void;
}

export function QuickNotepadDrawer({
  isOpen,
  onClose,
  notes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onNotify,
}: QuickNotepadDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Sticky Notes"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-[#f3f6fb] shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center justify-between bg-[#0f1e36] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#fef08a] text-[#292507]">
              <StickyNote className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold leading-none">Sticky Notes Board</h2>
              <p className="mt-0.5 text-[10px] text-slate-300">
                Auto-saved sticky reminders
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sticky notes"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <NotepadPanel
            notes={notes}
            onAddNote={onAddNote}
            onUpdateNote={onUpdateNote}
            onDeleteNote={onDeleteNote}
            onNotify={onNotify}
            compact
          />
        </div>
      </div>
    </div>
  );
}
