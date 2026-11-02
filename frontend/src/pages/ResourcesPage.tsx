import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  FlaskConical,
  MapPin,
  Search,
  SlidersHorizontal,
  Users,
  Wrench,
} from 'lucide-react';
import { resourceApi, type CampusResource } from '../lib/api';

const KIND_LABELS: Record<string, string> = {
  classroom: 'Classroom',
  lab: 'Laboratory',
  seminar_hall: 'Seminar hall',
  workshop: 'Workshop',
};

const KIND_ICONS = {
  classroom: Building2,
  lab: FlaskConical,
  seminar_hall: Users,
  workshop: Wrench,
};

function ResourceCard({ resource }: { resource: CampusResource }) {
  const Icon = KIND_ICONS[resource.kind] ?? Building2;

  return (
    <article className="room-card">
      <div className={`room-thumb room-thumb-${resource.kind}`}>
        {resource.imageUrl ? (
          <img src={resource.imageUrl} alt={`Photo of ${resource.name}`} loading="lazy" />
        ) : (
          <>
            <span className="room-thumb-code">{resource.code}</span>
            <Icon size={30} strokeWidth={1.4} />
            <span className="room-thumb-label">Photo coming soon</span>
          </>
        )}
      </div>

      <div className="room-card-body">
        <div className="room-card-top">
          <span className="mono-label">{KIND_LABELS[resource.kind] ?? resource.kind}</span>
          {resource.dataVerified ? (
            <span className="chip chip-success">Verified</span>
          ) : (
            <span className="chip chip-muted">Provisional</span>
          )}
        </div>
        <h2>{resource.name}</h2>
        <p className="room-location">
          <MapPin size={14} />
          {resource.blockName ?? 'Block to confirm'}
          {resource.floor !== null ? ` · Floor ${resource.floor}` : ''}
        </p>
        <p className="room-capacity">
          <Users size={14} /> Seats {resource.capacity}
          {resource.kind === 'seminar_hall' ? ` · min. ${resource.minOccupancy}` : ''}
        </p>

        <div className="room-amenities">
          {resource.amenities.slice(0, 3).map((amenity) => (
            <span key={amenity}>{amenity}</span>
          ))}
        </div>

        <Link to={`/app/rooms/${resource.resourceId}`} className="room-link">
          View &amp; book <ArrowRight size={15} />
        </Link>
      </div>
    </article>
  );
}

export function ResourcesPage() {
  const [resources, setResources] = useState<CampusResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [block, setBlock] = useState('');
  const [minCapacity, setMinCapacity] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);

    resourceApi
      .list({
        search: search || undefined,
        kind: kind || undefined,
        block: block || undefined,
        minCapacity: minCapacity ? Number(minCapacity) : undefined,
      })
      .then((data) => {
        if (!alive) return;
        setResources(data);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Could not load the catalogue.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [search, kind, block, minCapacity]);

  return (
    <div className="catalogue">
      <header className="page-head">
        <div>
          <p className="eyebrow">Module A · Reservations</p>
          <h1>Campus rooms &amp; labs.</h1>
          <p className="page-lede">
            Every space is available on Saturdays and Sundays only, with a 15-minute changeover
            between bookings.
          </p>
        </div>
        <Link to="/app/bookings" className="btn btn-outline">
          My bookings
        </Link>
      </header>

      <div className="filter-bar">
        <label className="filter-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search resources</span>
          <input
            type="search"
            placeholder="Search rooms, labs, or codes"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        <label className="filter-select">
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span className="sr-only">Resource type</span>
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">All types</option>
            <option value="classroom">Classrooms</option>
            <option value="lab">Laboratories</option>
            <option value="seminar_hall">Seminar halls</option>
            <option value="workshop">Workshops</option>
          </select>
        </label>

        <label className="filter-select">
          <span className="sr-only">Block</span>
          <select value={block} onChange={(event) => setBlock(event.target.value)}>
            <option value="">All blocks</option>
            <option value="CS">Computer Science</option>
            <option value="EC">Electronics</option>
            <option value="ME">Mechanical</option>
            <option value="SH">Seminar complex</option>
          </select>
        </label>

        <label className="filter-capacity">
          <span className="sr-only">Minimum capacity</span>
          <input
            type="number"
            min={1}
            placeholder="Min. seats"
            value={minCapacity}
            onChange={(event) => setMinCapacity(event.target.value)}
          />
        </label>
      </div>

      {loading && (
        <div className="room-grid" aria-label="Loading resources">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div className="room-card room-card-skeleton" key={item} />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="empty-state">
          <h2>Could not load the catalogue</h2>
          <p>{error}</p>
          <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && resources.length === 0 && (
        <div className="empty-state">
          <h2>No spaces match those filters</h2>
          <p>Try clearing the search or choosing a different block or type.</p>
        </div>
      )}

      {!loading && !error && resources.length > 0 && (
        <>
          <p className="result-count">
            {resources.length} {resources.length === 1 ? 'space' : 'spaces'}
          </p>
          <div className="room-grid">
            {resources.map((resource) => (
              <ResourceCard key={resource.resourceId} resource={resource} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
