import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle,
  Code,
  Database,
  FileText,
  Filter,
  Layers,
  Play,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  adminApi,
  type AdminAuditLog,
  type LabConcurrency,
  type LabConstraint,
  type LabExplainResult,
  type LabIndex,
  type LabTable,
} from '../../lib/api';
import { formatLongDate, formatTime } from '../../lib/time';

const PRESET_QUERIES = [
  {
    name: 'GiST Range Exclusion Check',
    description: 'Scans overlapping reservation time ranges using the PostgreSQL btree_gist index.',
    query: `SELECT reservation_id, resource_id, start_time, end_time, buffer_end
FROM reservations
WHERE resource_id = 1
  AND tstzrange(start_time, buffer_end) && tstzrange(NOW(), NOW() + interval '4 hours')
LIMIT 10;`,
  },
  {
    name: 'GIN Full-Text Search',
    description: 'Evaluates plainto_tsquery against the generated tsvector search column using GIN.',
    query: `SELECT listing_id, title, ts_rank(search_vector, plainto_tsquery('english', 'algorithms systems')) AS rank
FROM learning_listings
WHERE search_vector @@ plainto_tsquery('english', 'algorithms systems')
ORDER BY rank DESC;`,
  },
  {
    name: 'B-Tree Unique Index Lookup',
    description: 'Unique point lookup on institutional roll number.',
    query: `SELECT user_id, full_name, email, department, admission_year
FROM users
WHERE roll_number = '124cs0024';`,
  },
  {
    name: 'View Materialization & Aggregation',
    description: 'Execution plan for complex multi-join campus resource utilization view.',
    query: `SELECT code, name, kind, total_bookings, booked_hours, next_booking_at
FROM v_resource_utilization
ORDER BY total_bookings DESC
LIMIT 5;`,
  },
];

export function AdminLabPage() {
  const [activeTab, setActiveTab] = useState<
    'tables' | 'indexes' | 'constraints' | 'explain' | 'concurrency' | 'audit'
  >('tables');

  // Tables
  const [tables, setTables] = useState<LabTable[]>([]);
  // Indexes
  const [indexes, setIndexes] = useState<LabIndex[]>([]);
  // Constraints
  const [constraints, setConstraints] = useState<LabConstraint[]>([]);
  // Concurrency
  const [concurrency, setConcurrency] = useState<LabConcurrency | null>(null);
  // Audit
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditEntityFilter, setAuditEntityFilter] = useState('');

  // Explain
  const [sqlQuery, setSqlQuery] = useState(PRESET_QUERIES[0].query);
  const [explainResult, setExplainResult] = useState<LabExplainResult | null>(null);
  const [runningExplain, setRunningExplain] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTabData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'tables') {
        const res = await adminApi.labTables();
        setTables(res);
      } else if (activeTab === 'indexes') {
        const res = await adminApi.labIndexes();
        setIndexes(res);
      } else if (activeTab === 'constraints') {
        const res = await adminApi.labConstraints();
        setConstraints(res);
      } else if (activeTab === 'concurrency') {
        const res = await adminApi.labConcurrency();
        setConcurrency(res);
      } else if (activeTab === 'audit') {
        const res = await adminApi.labAudit(50, 0, auditEntityFilter || undefined);
        setAuditLogs(res.logs);
        setAuditTotal(res.total);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch DBMS diagnostics.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, auditEntityFilter]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  const handleRunExplain = async (queryToRun?: string) => {
    const q = queryToRun || sqlQuery;
    setRunningExplain(true);
    setError(null);
    try {
      const res = await adminApi.labExplain(q);
      setExplainResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'EXPLAIN execution failed.');
    } finally {
      setRunningExplain(false);
    }
  };

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow" style={{ color: 'var(--forest)' }}>
            PostgreSQL 16 Diagnostics · Evaluation Workbench
          </p>
          <h1>Admin DBMS Lab</h1>
          <p className="page-lede">
            Live relational inspection workbench for teaching assistant evaluation. Inspect database catalogs, GiST
            and GIN indexing, constraints, concurrency guarantees, and query execution plans.
          </p>
        </div>
      </header>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Lab Nav Tabs */}
      <div className="tab-pill-bar">
        <button
          type="button"
          className={`tab-pill ${activeTab === 'tables' ? 'active' : ''}`}
          onClick={() => setActiveTab('tables')}
        >
          <Database size={13} style={{ display: 'inline', marginRight: 4 }} /> 1. Tables &amp; Storage
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'indexes' ? 'active' : ''}`}
          onClick={() => setActiveTab('indexes')}
        >
          <Layers size={13} style={{ display: 'inline', marginRight: 4 }} /> 2. Indexes (GiST / GIN / B-Tree)
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'constraints' ? 'active' : ''}`}
          onClick={() => setActiveTab('constraints')}
        >
          <ShieldCheck size={13} style={{ display: 'inline', marginRight: 4 }} /> 3. Integrity Constraints
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'explain' ? 'active' : ''}`}
          onClick={() => setActiveTab('explain')}
        >
          <Terminal size={13} style={{ display: 'inline', marginRight: 4 }} /> 4. EXPLAIN ANALYZE
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'concurrency' ? 'active' : ''}`}
          onClick={() => setActiveTab('concurrency')}
        >
          <Activity size={13} style={{ display: 'inline', marginRight: 4 }} /> 5. Concurrency &amp; ACID
        </button>
        <button
          type="button"
          className={`tab-pill ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          <FileText size={13} style={{ display: 'inline', marginRight: 4 }} /> 6. Audit Trail Explorer
        </button>
      </div>

      {loading && activeTab !== 'explain' ? (
        <div className="detail-loading">
          <span className="spinner" /> Querying PostgreSQL internal catalogs…
        </div>
      ) : activeTab === 'tables' ? (
        /* Tab 1: Tables */
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Table Name</th>
                <th>Estimated Rows</th>
                <th>Table Data Size</th>
                <th>Index Size</th>
                <th>Total On-Disk Size</th>
              </tr>
            </thead>
            <tbody>
              {tables.map((t) => (
                <tr key={t.tableName}>
                  <td>
                    <code className="mono-val">{t.tableName}</code>
                  </td>
                  <td>{t.rowCount.toLocaleString()} rows</td>
                  <td>{t.tableSize}</td>
                  <td>{t.indexSize}</td>
                  <td>
                    <strong>{t.totalSize}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'indexes' ? (
        /* Tab 2: Indexes */
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Table</th>
                <th>Index Name</th>
                <th>Type</th>
                <th>Uniqueness</th>
                <th>SQL Definition</th>
              </tr>
            </thead>
            <tbody>
              {indexes.map((idx) => (
                <tr key={idx.indexName}>
                  <td>
                    <span className="mono-val">{idx.tableName}</span>
                  </td>
                  <td>
                    <strong>{idx.indexName}</strong>
                  </td>
                  <td>
                    <span
                      className={`chip ${
                        idx.type === 'gist'
                          ? 'chip-amber'
                          : idx.type === 'gin'
                            ? 'chip-success'
                            : 'chip-muted'
                      }`}
                    >
                      {idx.type.toUpperCase()}
                    </span>
                  </td>
                  <td>{idx.isUnique ? <span className="chip chip-success">UNIQUE</span> : 'Non-unique'}</td>
                  <td>
                    <code
                      style={{
                        fontSize: '11px',
                        color: 'var(--ink)',
                        display: 'block',
                        maxWidth: '480px',
                        overflowX: 'auto',
                      }}
                    >
                      {idx.definition}
                    </code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'constraints' ? (
        /* Tab 3: Constraints */
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Constraint Name</th>
                <th>Target Table</th>
                <th>Type</th>
                <th>Constraint Rule Definition</th>
              </tr>
            </thead>
            <tbody>
              {constraints.map((c) => (
                <tr key={c.constraintName}>
                  <td>
                    <strong>{c.constraintName}</strong>
                  </td>
                  <td>
                    <span className="mono-val">{c.tableName}</span>
                  </td>
                  <td>
                    <span
                      className={`chip ${
                        c.type.includes('EXCLUSION')
                          ? 'chip-amber'
                          : c.type.includes('CHECK')
                            ? 'chip-success'
                            : 'chip-muted'
                      }`}
                    >
                      {c.type}
                    </span>
                  </td>
                  <td>
                    <code
                      style={{
                        fontSize: '11.5px',
                        color: 'var(--ink)',
                        display: 'block',
                        maxWidth: '520px',
                        overflowX: 'auto',
                      }}
                    >
                      {c.definition}
                    </code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'explain' ? (
        /* Tab 4: EXPLAIN ANALYZE */
        <div>
          <div style={{ marginBottom: '16px' }}>
            <p className="mono-label" style={{ marginBottom: '8px' }}>
              Select a benchmark DBMS query to explain:
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {PRESET_QUERIES.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={() => {
                    setSqlQuery(p.query);
                    void handleRunExplain(p.query);
                  }}
                >
                  <Code size={13} /> {p.name}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>SQL Query (Read-only SELECT statement)</span>
            <textarea
              className="input textarea"
              rows={5}
              style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', lineHeight: 1.5 }}
              value={sqlQuery}
              onChange={(e) => setSqlQuery(e.target.value)}
            />
          </label>

          <div style={{ marginTop: '10px' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={runningExplain}
              onClick={() => void handleRunExplain()}
            >
              <Play size={14} /> {runningExplain ? 'Executing EXPLAIN…' : 'Execute EXPLAIN ANALYZE'}
            </button>
          </div>

          {explainResult && (
            <div style={{ marginTop: '24px' }}>
              <div className="section-row">
                <h2>Execution Plan Summary</h2>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <span className="chip chip-success">
                    Execution: {explainResult.executionTimeMs?.toFixed(3) || 0} ms
                  </span>
                  <span className="chip chip-muted">
                    Planning: {explainResult.planningTimeMs?.toFixed(3) || 0} ms
                  </span>
                </div>
              </div>

              <div className="dbms-console">
                <pre>{JSON.stringify(explainResult.plan, null, 2)}</pre>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'concurrency' ? (
        /* Tab 5: Concurrency & ACID */
        <div>
          <div className="panel" style={{ marginBottom: '20px' }}>
            <h2>Concurrency Controls in SeatSync</h2>
            <p className="page-lede" style={{ fontSize: '14px', marginTop: '6px' }}>
              SeatSync completely avoids double-booking, race conditions, and phantom oversells through database-level
              guarantees rather than fragile Node.js in-memory locks.
            </p>

            <div className="action-grid" style={{ marginTop: '18px' }}>
              <div className="feature-card">
                <h3>1. GiST Range Exclusion</h3>
                <p>
                  Enforces that no two reservations for the same resource overlap, including a mandatory 15-minute
                  changeover buffer (<code className="mono-val">buffer_end</code>).
                </p>
                <div style={{ marginTop: '8px' }}>
                  <span className="chip chip-success">Exclusion Active</span>
                </div>
              </div>

              <div className="feature-card">
                <h3>2. SELECT ... FOR UPDATE Row Locks</h3>
                <p>
                  When registering for library peer study or events, the row is locked in PostgreSQL to prevent
                  concurrent requests from exceeding the capacity of 4 learners.
                </p>
                <div style={{ marginTop: '8px' }}>
                  <span className="chip chip-success">Pessimistic Locking</span>
                </div>
              </div>

              <div className="feature-card">
                <h3>3. Idempotent Fee Ledger</h3>
                <p>
                  Every payment transaction carries an idempotency key with a partial unique index, preventing duplicate
                  charges and recording transactions in paise.
                </p>
                <div style={{ marginTop: '8px' }}>
                  <span className="chip chip-success">Unique Constraint</span>
                </div>
              </div>

              <div className="feature-card">
                <h3>4. Append-Only 7-Day Retention</h3>
                <p>
                  Audit log and payment event triggers reject UPDATE statements and forbid DELETE operations before
                  the 7-day retention window.
                </p>
                <div style={{ marginTop: '8px' }}>
                  <span className="chip chip-success">Trigger Enforced</span>
                </div>
              </div>
            </div>
          </div>

          {concurrency && (
            <div>
              <h3>Active Database Triggers ({concurrency.activeTriggersCount})</h3>
              <div className="admin-table-wrapper" style={{ marginTop: '10px' }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Table</th>
                      <th>Trigger Name</th>
                      <th>Timing</th>
                      <th>Event</th>
                    </tr>
                  </thead>
                  <tbody>
                    {concurrency.triggers.map((t) => (
                      <tr key={`${t.table}-${t.name}`}>
                        <td>
                          <span className="mono-val">{t.table}</span>
                        </td>
                        <td>
                          <strong>{t.name}</strong>
                        </td>
                        <td>{t.timing}</td>
                        <td>
                          <span className="chip chip-muted">{t.event}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Tab 6: Audit Trail Explorer */
        <div>
          <div className="filter-bar">
            <label className="filter-search" style={{ maxWidth: '320px' }}>
              <Filter size={16} />
              <select
                className="input"
                style={{ border: 'none', background: 'transparent', padding: '0 8px' }}
                value={auditEntityFilter}
                onChange={(e) => setAuditEntityFilter(e.target.value)}
              >
                <option value="">All entity types</option>
                <option value="reservation">Reservations</option>
                <option value="user">Users &amp; Auth</option>
                <option value="listing">Learning Listings</option>
                <option value="learning_registration">Learning Registrations</option>
                <option value="equipment_loan">Equipment Loans</option>
                <option value="fee_transaction">Fee Transactions</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </label>
            <span className="mono-label" style={{ alignSelf: 'center' }}>
              {auditTotal} total audit records
            </span>
          </div>

          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Log ID</th>
                  <th>Timestamp (IST)</th>
                  <th>Actor</th>
                  <th>Entity</th>
                  <th>Action</th>
                  <th>JSON Details</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((a) => (
                  <tr key={a.logId}>
                    <td>#{a.logId}</td>
                    <td>
                      <div>{formatLongDate(a.createdAt)}</div>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{formatTime(a.createdAt)}</div>
                    </td>
                    <td>
                      {a.actorName ? (
                        <span>
                          {a.actorName}{' '}
                          {a.actorRoll && <span className="mono-val">{a.actorRoll}</span>}
                        </span>
                      ) : (
                        <span className="mono-label">System / Guest</span>
                      )}
                    </td>
                    <td>
                      <span className="mono-val">
                        {a.entityType}:{a.entityId || '0'}
                      </span>
                    </td>
                    <td>
                      <span className="chip chip-success">{a.action}</span>
                    </td>
                    <td>
                      <pre
                        style={{
                          margin: 0,
                          fontSize: '11px',
                          color: 'var(--ink-2)',
                          maxHeight: '70px',
                          overflowY: 'auto',
                          background: 'var(--paper)',
                          padding: '4px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        {JSON.stringify(a.details, null, 2)}
                      </pre>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

