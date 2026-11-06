import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  CheckCircle,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code,
  Database,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  Play,
  Search,
  ShieldCheck,
  Square,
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
import {
  DEMO_STEPS,
  NORMALIZATION_PROOFS,
  SCHEMA_ENTITIES,
  VIVA_QUESTIONS,
} from './labData';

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
    'tables' | 'indexes' | 'constraints' | 'explain' | 'concurrency' | 'audit' | 'docs'
  >('tables');

  // Documentation & Viva State
  const [activeDocSection, setActiveDocSection] = useState<'viva' | 'demo' | 'schemas' | 'normalization'>('viva');
  const [vivaCategory, setVivaCategory] = useState<string>('All');
  const [expandedQuestions, setExpandedQuestions] = useState<Record<string, boolean>>({ 'viva-1': true, 'viva-3': true });
  const [completedDemoSteps, setCompletedDemoSteps] = useState<Record<string, boolean>>({});
  const [searchViva, setSearchViva] = useState('');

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
    if (activeTab === 'docs') {
      setLoading(false);
      return;
    }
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
        <button
          type="button"
          className={`tab-pill ${activeTab === 'docs' ? 'active' : ''}`}
          onClick={() => setActiveTab('docs')}
        >
          <BookOpen size={13} style={{ display: 'inline', marginRight: 4 }} /> 7. Documentation &amp; Viva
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
      ) : activeTab === 'audit' ? (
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
      ) : (
        /* Tab 7: Documentation & Viva Evaluation Suite */
        <div>
          {/* Doc Section Pills */}
          <div className="tab-pill-bar" style={{ marginBottom: '20px' }}>
            <button
              type="button"
              className={`tab-pill ${activeDocSection === 'viva' ? 'active' : ''}`}
              onClick={() => setActiveDocSection('viva')}
            >
              <GraduationCap size={13} style={{ display: 'inline', marginRight: 4 }} /> Viva Q&amp;A Explorer
            </button>
            <button
              type="button"
              className={`tab-pill ${activeDocSection === 'demo' ? 'active' : ''}`}
              onClick={() => setActiveDocSection('demo')}
            >
              <Play size={13} style={{ display: 'inline', marginRight: 4 }} /> 10-Minute Demo Script
            </button>
            <button
              type="button"
              className={`tab-pill ${activeDocSection === 'schemas' ? 'active' : ''}`}
              onClick={() => setActiveDocSection('schemas')}
            >
              <Database size={13} style={{ display: 'inline', marginRight: 4 }} /> Schema &amp; Key Relations
            </button>
            <button
              type="button"
              className={`tab-pill ${activeDocSection === 'normalization' ? 'active' : ''}`}
              onClick={() => setActiveDocSection('normalization')}
            >
              <ShieldCheck size={13} style={{ display: 'inline', marginRight: 4 }} /> Normalization (BCNF)
            </button>
          </div>

          {activeDocSection === 'viva' ? (
            /* Sub-tab 1: Viva Q&A Explorer */
            <div>
              <div className="filter-bar" style={{ marginBottom: '16px', gap: '12px', flexWrap: 'wrap' }}>
                <label className="filter-search" style={{ minWidth: '260px' }}>
                  <Search size={15} />
                  <input
                    type="search"
                    className="input"
                    style={{ border: 'none', background: 'transparent', padding: '0 8px' }}
                    placeholder="Search viva questions..."
                    value={searchViva}
                    onChange={(e) => setSearchViva(e.target.value)}
                  />
                </label>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {['All', 'Keys & Relations', 'Normalization', 'Transactions & ACID', 'Indexing & Storage', 'Concurrency & Isolation'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`btn btn-small ${vivaCategory === cat ? 'btn-primary' : 'btn-outline'}`}
                      style={{ fontSize: '12px' }}
                      onClick={() => setVivaCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {VIVA_QUESTIONS
                  .filter((q) => vivaCategory === 'All' || q.category === vivaCategory)
                  .filter((q) =>
                    !searchViva ||
                    q.question.toLowerCase().includes(searchViva.toLowerCase()) ||
                    q.shortAnswer.toLowerCase().includes(searchViva.toLowerCase())
                  )
                  .map((q) => {
                    const isExpanded = !!expandedQuestions[q.id];
                    return (
                      <div key={q.id} className="panel" style={{ padding: '18px 22px' }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            cursor: 'pointer',
                            gap: '12px',
                          }}
                          onClick={() =>
                            setExpandedQuestions((prev) => ({
                              ...prev,
                              [q.id]: !prev[q.id],
                            }))
                          }
                        >
                          <div>
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                              <span className="chip chip-muted" style={{ fontSize: '11px' }}>
                                {q.category}
                              </span>
                              <span className="mono-label" style={{ fontSize: '11px' }}>
                                {q.verifiedIn}
                              </span>
                            </div>
                            <h3 style={{ fontSize: '16px', lineHeight: 1.35, color: 'var(--ink)' }}>
                              {q.question}
                            </h3>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            style={{ padding: '4px', color: 'var(--muted)' }}
                            aria-label={isExpanded ? 'Collapse answer' : 'Expand answer'}
                          >
                            {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                          </button>
                        </div>

                        {/* Always display concise answer */}
                        <p style={{ marginTop: '10px', fontSize: '13.5px', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                          <strong>Answer summary:</strong> {q.shortAnswer}
                        </p>

                        {/* Detailed expansion */}
                        {isExpanded && (
                          <div
                            style={{
                              marginTop: '14px',
                              paddingTop: '14px',
                              borderTop: '1px solid var(--line)',
                            }}
                          >
                            <p style={{ fontSize: '13.5px', color: 'var(--ink)', lineHeight: 1.6, marginBottom: '10px' }}>
                              {q.detailedAnswer}
                            </p>
                            {q.codeSnippet && (
                              <div className="dbms-console" style={{ marginTop: '10px' }}>
                                <pre style={{ margin: 0, fontSize: '12px' }}>{q.codeSnippet}</pre>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : activeDocSection === 'demo' ? (
            /* Sub-tab 2: 10-Minute Demo Script */
            <div>
              <div className="alert alert-success" style={{ marginBottom: '18px' }}>
                <CheckCircle size={16} />
                <div>
                  <strong>Evaluation Walkthrough:</strong> Follow this interactive checklist minute by minute during your
                  demonstration to the professor and TA. Check off each milestone as you present it.
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {DEMO_STEPS.map((step, idx) => {
                  const isDone = !!completedDemoSteps[step.minute];
                  return (
                    <div
                      key={step.minute}
                      className="panel"
                      style={{
                        padding: '18px 22px',
                        borderLeft: isDone ? '4px solid var(--forest)' : '4px solid var(--line-strong)',
                        background: isDone ? 'rgba(31, 92, 69, 0.03)' : 'var(--surface)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            style={{ padding: '2px' }}
                            onClick={() =>
                              setCompletedDemoSteps((prev) => ({
                                ...prev,
                                [step.minute]: !prev[step.minute],
                              }))
                            }
                          >
                            {isDone ? (
                              <CheckSquare size={20} color="var(--forest)" />
                            ) : (
                              <Square size={20} color="var(--muted)" />
                            )}
                          </button>
                          <div>
                            <span className="chip chip-amber" style={{ fontSize: '11px', marginRight: '8px' }}>
                              {step.minute}
                            </span>
                            <strong style={{ fontSize: '16px', color: 'var(--ink)' }}>{step.title}</strong>
                          </div>
                        </div>
                        <span className="chip chip-outline" style={{ fontSize: '11px' }}>
                          Screen: {step.screen}
                        </span>
                      </div>

                      <div style={{ marginTop: '12px', paddingLeft: '32px' }}>
                        <p style={{ fontSize: '13.5px', color: 'var(--ink-2)', lineHeight: 1.5, marginBottom: '6px' }}>
                          <strong>Examiner Script:</strong> {step.script}
                        </p>
                        <div
                          style={{
                            fontSize: '12.5px',
                            color: 'var(--forest)',
                            background: 'var(--paper)',
                            padding: '6px 12px',
                            borderRadius: '4px',
                            display: 'inline-block',
                            marginTop: '4px',
                          }}
                        >
                          <strong>Key Checkpoint:</strong> {step.checkpoint}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : activeDocSection === 'schemas' ? (
            /* Sub-tab 3: Schema & Key Relations */
            <div>
              <div className="panel" style={{ marginBottom: '18px' }}>
                <h2>Relational Architecture Overview</h2>
                <p className="page-lede" style={{ fontSize: '14px', marginTop: '6px' }}>
                  SeatSync consists of 12 normalized tables enforcing strict candidate keys, composite junction keys,
                  and foreign key referential actions (CASCADE, RESTRICT, and SET NULL).
                </p>
              </div>

              <div className="action-grid">
                {SCHEMA_ENTITIES.map((ent) => (
                  <div key={ent.name} className="feature-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <code className="mono-val" style={{ fontSize: '14px', fontWeight: 600 }}>
                        {ent.name}
                      </code>
                      <span className="chip chip-success" style={{ fontSize: '11px' }}>
                        {ent.type}
                      </span>
                    </div>

                    <div style={{ fontSize: '12.5px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div>
                        <strong>Primary Key:</strong> <span className="mono-val">{ent.primaryKey}</span>
                      </div>
                      <div>
                        <strong>Candidate Keys:</strong>{' '}
                        {ent.candidateKeys.map((k) => (
                          <span key={k} className="mono-val" style={{ marginRight: '4px' }}>
                            {k}
                          </span>
                        ))}
                      </div>
                      {ent.foreignKeys.length > 0 && (
                        <div>
                          <strong>Foreign Keys:</strong>
                          <ul style={{ margin: '2px 0 0 16px', padding: 0 }}>
                            {ent.foreignKeys.map((fk) => (
                              <li key={fk} className="mono-val" style={{ fontSize: '11.5px' }}>
                                {fk}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '4px' }}>
                      <strong>Integrity Rules:</strong> {ent.invariants}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Sub-tab 4: Normalization Proofs (BCNF) */
            <div>
              <div className="panel" style={{ marginBottom: '18px' }}>
                <h2>BCNF Normalization Proofs</h2>
                <p className="page-lede" style={{ fontSize: '14px', marginTop: '6px' }}>
                  A relation schema R is in Boyce-Codd Normal Form (BCNF) if for every non-trivial functional dependency
                  X → Y, X is a super key of R. SeatSync relations satisfy BCNF with zero redundancy.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {NORMALIZATION_PROOFS.map((np) => (
                  <div key={np.table} className="panel" style={{ padding: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <h3 style={{ fontSize: '18px', color: 'var(--ink)' }}>Table: {np.table}</h3>
                      <span className="chip chip-success">Achieves {np.form}</span>
                    </div>

                    <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                      <div>
                        <strong>Candidate Keys:</strong> <span className="mono-val">{np.candidateKeys}</span>
                      </div>
                      <div>
                        <strong>Functional Dependencies (F):</strong>
                        <ul style={{ margin: '4px 0 0 20px', padding: 0 }}>
                          {np.dependencies.map((d) => (
                            <li key={d} className="mono-val" style={{ fontSize: '12px' }}>
                              {d}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '10px 14px',
                        background: 'var(--paper)',
                        borderRadius: '6px',
                        borderLeft: '3px solid var(--forest)',
                      }}
                    >
                      <p style={{ fontSize: '13px', color: 'var(--ink)', lineHeight: 1.55 }}>
                        <strong>Proof of BCNF:</strong> {np.proof}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

