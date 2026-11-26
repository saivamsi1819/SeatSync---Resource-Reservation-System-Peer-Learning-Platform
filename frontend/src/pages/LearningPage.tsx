import { useEffect, useState } from 'react';
import { CalendarDays, Clock, MapPin, Plus, Search, Users } from 'lucide-react';
import { ApiError, learningApi, type LearningListing, type Skill } from '../lib/api';
import { formatLongDate, formatTime } from '../lib/time';
import { useAuth } from '../context/AuthContext';

const INITIAL_FORM = {
  skillId: '',
  title: '',
  description: '',
  format: 'group' as 'group' | 'individual',
  difficulty: 'beginner' as 'beginner' | 'intermediate' | 'advanced',
  maxParticipants: '4',
  startTime: '',
  endTime: '',
};

export function LearningPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<LearningListing[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [joined, setJoined] = useState<Set<number>>(new Set());
  const [form, setForm] = useState(INITIAL_FORM);

  const load = async () => {
    try {
      const [list, available, my] = await Promise.all([
        learningApi.listings(search),
        learningApi.skills(),
        learningApi.myRequests(),
      ]);
      setItems(list);
      setSkills(available);
      setJoined(new Set(my.filter((r) => r.status === 'accepted').map((r) => r.listingId)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load library learning events.');
    }
  };

  useEffect(() => {
    void load();
  }, [search]);

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    // Immediately clear error when user modifies any input to rectify
    if (error) setError(null);
    if (notice) setNotice(null);
  };

  const handleToggleOpen = () => {
    if (open) {
      setOpen(false);
      setError(null);
    } else {
      setForm(INITIAL_FORM);
      setError(null);
      setOpen(true);
    }
  };

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();

    // Client-side validations with clear actionable messages
    if (!form.skillId) {
      setError('Please choose a skill from the list.');
      return;
    }
    if (form.title.trim().length < 4) {
      setError('Title must be at least 4 characters long.');
      return;
    }
    if (form.description.trim().length < 20) {
      setError('Description must be at least 20 characters long (currently ' + form.description.trim().length + ' characters).');
      return;
    }
    if (!form.startTime || !form.endTime) {
      setError('Please specify both start and end times for the session.');
      return;
    }

    const start = new Date(form.startTime);
    const end = new Date(form.endTime);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      setError('Please enter valid dates and times.');
      return;
    }
    if (start <= new Date()) {
      setError('Start time must be in the future.');
      return;
    }
    if (end <= start) {
      setError('End time must be after the start time.');
      return;
    }

    try {
      await learningApi.create({
        ...form,
        skillId: Number(form.skillId),
        maxParticipants: form.format === 'individual' ? 1 : Number(form.maxParticipants),
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      });
      setOpen(false);
      setError(null);
      setNotice('Library learning event published.');
      setForm(INITIAL_FORM);
      await load();
    } catch (x) {
      if (x instanceof ApiError) {
        if (x.details && x.details.length > 0) {
          setError(x.details.map((d) => d.message).join(' '));
        } else {
          setError(x.message);
        }
      } else if (x instanceof Error) {
        setError(x.message);
      } else {
        setError('Could not publish event.');
      }
    }
  };

  const action = async (id: number, type: 'register' | 'unregister' | 'cancel') => {
    try {
      if (type === 'register') await learningApi.register(id);
      if (type === 'unregister') await learningApi.unregister(id);
      if (type === 'cancel') await learningApi.cancel(id);
      setNotice(
        type === 'register'
          ? 'You are registered.'
          : type === 'unregister'
            ? 'Your registration was cancelled.'
            : 'Library learning event cancelled.'
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update this learning event.');
    }
  };

  return (
    <div className="learning-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Library peer learning · IST</p>
          <h1>Learn together in the library.</h1>
          <p className="page-lede">
            Every peer-learning event happens in the library. Four learners maximum, registered first come first served.
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleToggleOpen}>
          <Plus size={16} /> Create library event
        </button>
      </header>

      {notice && <div className="alert alert-success">{notice}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {open && (
        <form className="learning-form panel" onSubmit={publish}>
          <div className="panel-head">
            <h2>New library learning event</h2>
            <span className="mono-label">Maximum 4 learners</span>
          </div>

          <div className="form-grid">
            <label className="field">
              <span>Skill</span>
              <select
                className="input"
                required
                value={form.skillId}
                onChange={(e) => updateField('skillId', e.target.value)}
              >
                <option value="">Choose a skill</option>
                {skills.map((s) => (
                  <option key={s.skillId} value={s.skillId}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Title</span>
              <input
                className="input"
                required
                minLength={4}
                maxLength={160}
                placeholder="e.g. Intro to Indexing"
                value={form.title}
                onChange={(e) => updateField('title', e.target.value)}
              />
              {form.title.length > 0 && form.title.trim().length < 4 && (
                <span className="field-hint">Minimum 4 characters</span>
              )}
            </label>

            <label className="field field-wide">
              <span>What will learners study?</span>
              <textarea
                className="input textarea"
                rows={3}
                required
                minLength={20}
                maxLength={4000}
                placeholder="Explain the topic, prerequisites, and what learners will study (at least 20 characters)..."
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
              />
              <span className="field-hint">
                {form.description.trim().length < 20 ? (
                  <>Minimum 20 characters ({form.description.trim().length}/20)</>
                ) : (
                  <>{form.description.trim().length} characters</>
                )}
              </span>
            </label>

            <label className="field">
              <span>Start time (IST)</span>
              <input
                className="input"
                type="datetime-local"
                required
                value={form.startTime}
                onChange={(e) => updateField('startTime', e.target.value)}
              />
            </label>

            <label className="field">
              <span>End time (IST)</span>
              <input
                className="input"
                type="datetime-local"
                required
                value={form.endTime}
                onChange={(e) => updateField('endTime', e.target.value)}
              />
            </label>

            <label className="field">
              <span>Format</span>
              <select
                className="input"
                value={form.format}
                onChange={(e) => updateField('format', e.target.value as 'group' | 'individual')}
              >
                <option value="group">Group study</option>
                <option value="individual">One-to-one</option>
              </select>
            </label>

            {form.format === 'group' && (
              <label className="field">
                <span>Places</span>
                <input
                  className="input"
                  type="number"
                  min="2"
                  max="4"
                  value={form.maxParticipants}
                  onChange={(e) => updateField('maxParticipants', e.target.value)}
                />
              </label>
            )}
          </div>

          <div className="form-actions">
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
            >
              Cancel
            </button>
            <button className="btn btn-primary" type="submit">
              Publish event
            </button>
          </div>
        </form>
      )}

      <div className="filter-bar">
        <label className="filter-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search library events"
          />
        </label>
      </div>

      <div className="learning-grid">
        {items.map((l) => {
          const registered = joined.has(l.listingId);
          const full = l.registeredCount >= l.maxParticipants;
          const host = l.teacherId === user?.userId;

          return (
            <article className="learning-card" key={l.listingId}>
              <div className="learning-card-top">
                <span className="mono-label">Library</span>
                <span className="chip chip-success">
                  {l.registeredCount}/{l.maxParticipants} registered
                </span>
              </div>
              <h2>{l.title}</h2>
              <p>{l.description}</p>
              {l.startTime && (
                <div className="learning-meta">
                  <span>
                    <CalendarDays size={14} />
                    {formatLongDate(l.startTime)}
                  </span>
                  <span>
                    <Clock size={14} />
                    {formatTime(l.startTime)}–{l.endTime && formatTime(l.endTime)} IST
                  </span>
                  <span>
                    <MapPin size={14} />
                    Library
                  </span>
                  <span>
                    <Users size={14} />
                    {l.registeredCount} registered
                  </span>
                </div>
              )}
              {host ? (
                <button className="btn btn-outline btn-small" onClick={() => void action(l.listingId, 'cancel')}>
                  Cancel event
                </button>
              ) : registered ? (
                <button className="btn btn-outline btn-small" onClick={() => void action(l.listingId, 'unregister')}>
                  Unregister
                </button>
              ) : (
                <button
                  className="btn btn-primary btn-small"
                  disabled={full}
                  onClick={() => void action(l.listingId, 'register')}
                >
                  {full ? 'Full' : 'Register'}
                </button>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
