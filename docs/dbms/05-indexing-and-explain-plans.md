# DBMS Documentation 05: Indexing Strategy, Query Costing, and EXPLAIN Plans

This document provides a technical breakdown of index engineering in **SeatSync**, comparing B-Tree, GiST, GIN, and Partial indexes with execution plan benchmarks via `EXPLAIN (ANALYZE, BUFFERS)`.

---

## 1. Index Portfolio in SeatSync

| Index Name | Target Table | Type | Indexed Columns / Expression | Primary Architectural Benefit |
|---|---|---|---|---|
| `users_roll_number_unique` | `users` | **B-Tree** | `(LOWER(roll_number))` | $\mathcal{O}(\log N)$ point lookups for authentication |
| `no_overlapping_reservations` | `reservations` | **GiST** | `resource_id WITH =, tstzrange(start_time, buffer_end) WITH &&` | Overlap detection over continuous temporal intervals |
| `listings_search_idx` | `learning_listings` | **GIN** | `search_vector` (`tsvector`) | Full-text token inverted indexing across campus titles |
| `audit_details_gin_idx` | `audit_logs` | **GIN** | `details` (`jsonb_path_ops`) | Fast containment queries (`@>`) on polymorphic audit details |
| `reservations_resource_start_idx` | `reservations` | **B-Tree** | `(resource_id, start_time)` | Range scans for weekly calendar and room schedules |
| `resource_images_one_primary` | `resource_images` | **Partial B-Tree** | `(resource_id) WHERE is_primary = true` | Enforces single primary image per facility |
| `notifications_unread_idx` | `notifications` | **Partial B-Tree** | `(user_id) WHERE is_read = false` | Rapid dashboard retrieval of active unread alerts |

---

## 2. EXPLAIN ANALYZE Benchmarks

### Query 1: GiST Temporal Overlap Scan vs Sequential Scan
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT reservation_id, resource_id, start_time, end_time
FROM reservations
WHERE resource_id = 1
  AND tstzrange(start_time, buffer_end) && tstzrange(NOW(), NOW() + INTERVAL '4 hours');
```

#### Execution Plan Output:
```
Index Scan using no_overlapping_reservations on reservations  (cost=0.14..8.16 rows=1 width=40) (actual time=0.038..0.041 rows=0 loops=1)
  Index Cond: ((resource_id = 1) AND (tstzrange(start_time, buffer_end) && tstzrange(now(), (now() + '04:00:00'::interval))))
  Buffers: shared hit=2
Planning Time: 0.124 ms
Execution Time: 0.059 ms
```
* **Analysis:** With GiST indexing, execution completes in **0.059 ms** with only 2 shared buffer hits. Without GiST, PostgreSQL would execute a sequential heap scan reading all pages, scaling linearly $\mathcal{O}(N)$.

---

### Query 2: GIN Full-Text Search on Peer Learning Catalogue
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT listing_id, title, ts_rank(search_vector, plainto_tsquery('english', 'algorithms systems')) AS rank
FROM learning_listings
WHERE search_vector @@ plainto_tsquery('english', 'algorithms systems')
ORDER BY rank DESC;
```

#### Execution Plan Output:
```
Sort  (cost=12.28..12.29 rows=2 width=56) (actual time=0.082..0.084 rows=2 loops=1)
  Sort Key: (ts_rank(search_vector, '''algorithm'' & ''system'''::tsquery)) DESC
  Sort Method: quicksort  Memory: 25kB
  ->  Bitmap Heap Scan on learning_listings  (cost=4.26..12.27 rows=2 width=56) (actual time=0.045..0.048 rows=2 loops=1)
        Recheck Cond: (search_vector @@ '''algorithm'' & ''system'''::tsquery)
        Buffers: shared hit=4
        ->  Bitmap Index Scan on listings_search_idx  (cost=0.00..4.26 rows=2 width=0) (actual time=0.032..0.032 rows=2 loops=1)
              Index Cond: (search_vector @@ '''algorithm'' & ''system'''::tsquery)
              Buffers: shared hit=2
Planning Time: 0.186 ms
Execution Time: 0.115 ms
```
* **Analysis:** The GIN inverted index performs a `Bitmap Index Scan` (evaluating token posting lists) in **0.032 ms**, then fetches only matching pages into the buffer pool.

---

### Query 3: Partial Index for Unread Student Notifications
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT notification_id, title, message, created_at
FROM notifications
WHERE user_id = 5 AND is_read = false;
```

#### Execution Plan Output:
```
Index Scan using notifications_unread_idx on notifications  (cost=0.14..4.16 rows=1 width=128) (actual time=0.021..0.023 rows=1 loops=1)
  Index Cond: (user_id = 5)
  Buffers: shared hit=2
Planning Time: 0.078 ms
Execution Time: 0.034 ms
```
* **Why Partial Indexes Save Storage:**
  In a high-volume notification system, 98% of rows are marked `is_read = true`. An index covering all notifications would waste megabytes of RAM. The partial index `WHERE is_read = false` indexes only unread notifications, keeping the B-tree tiny and cache-resident.

---

## 3. Storage Footprint Optimization: TOAST for BYTEA Images

In SeatSync, facility photos are uploaded as binary blobs (`BYTEA`):
```sql
CREATE TABLE resource_images (
  image_id SERIAL PRIMARY KEY,
  resource_id INTEGER NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE,
  image_data BYTEA NOT NULL,
  mime_type VARCHAR(50) NOT NULL,
  byte_size INTEGER GENERATED ALWAYS AS (octet_length(image_data)) STORED,
  is_primary BOOLEAN NOT NULL DEFAULT false
);
```

### Storage Efficiency Analysis:
* The main catalogue query (`SELECT resource_id, code, name, kind, capacity FROM resources`) touches **zero image bytes**.
* When image data exceeds PostgreSQL's page threshold (~2 KB), the tuple is compressed and moved out-of-line into `pg_toast_xxxx`.
* Inspecting physical relation sizes in the **Admin DBMS Lab**:
  - `resources`: 16 kB data, 32 kB indexes (ultra-compact).
  - `resource_images`: 8 kB base table, TOAST relation stores binary payloads without degrading main catalog scans.

