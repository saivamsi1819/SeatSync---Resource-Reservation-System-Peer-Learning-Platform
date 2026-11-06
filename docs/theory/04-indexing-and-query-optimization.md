# DBMS Theory 04: Storage, Indexing, and Query Optimization

This document covers physical storage organization, indexing data structures (B-Tree, B+ Tree, GiST, GIN), cost-based query optimization, and execution plan analysis.

---

## 1. Physical Storage and Page Organization

### 1.1 Disk Blocks and Buffer Pool
* Relational data is organized on disk into fixed-size **pages (blocks)**, typically 8 KB in PostgreSQL.
* The **Buffer Pool (Shared Buffers)** is an in-memory cache managed by the DBMS using replacement policies (Clock sweep / LRU) to minimize expensive disk I/O.
* Each page contains:
  1. **Page Header:** LSN (Log Sequence Number), checksum, free space boundaries.
  2. **Line Pointers (Item Identifiers):** Array of pointers $\langle \text{offset}, \text{length} \rangle$ to individual tuples on the page.
  3. **Tuple Storage:** Physical data bytes growing upward from page bottom.
  4. **Tuple Identifier (TID):** Physical pointer $\langle \text{Block Number}, \text{Offset Number} \rangle$.

### 1.2 The TOAST Architecture (The Oversized-Attribute Storage Technique)
* PostgreSQL pages cannot exceed 8 KB, and rows cannot span multiple pages.
* Attributes exceeding roughly 2 KB (like images or large text) trigger TOAST:
  1. In-line compression (lz4 / pglz).
  2. Out-of-line storage in a separate, dedicated TOAST table divided into chunks.
* *SeatSync Application:* Binary photos in `resource_images(image_data BYTEA)` are automatically TOASTed, keeping catalogue table pages compact and query cache hits high.

---

## 2. Index Structures

An index is an auxiliary data structure designed to accelerate data retrieval operations at the cost of additional storage and write overhead.

### 2.1 B+ Tree (Standard Relational Index)
A balanced multi-way search tree characterized by parameter $b$ (fanout):
1. **Root node:** Has at least 2 children (unless tree has $< b$ entries).
2. **Internal nodes:** Hold $k$ keys and $k+1$ pointers, where $\lceil b/2 \rceil \le k+1 \le b$. They serve exclusively as navigational routers.
3. **Leaf nodes:** All leaf nodes appear at identical depth. They store actual search keys and tuple pointers (TIDs).
4. **Linked leaf level:** Leaves are linked bidirectionally in sequential order, making range scans $\mathcal{O}(\log_b N + \text{scan})$ exceptionally fast.

### 2.2 Generalized Search Tree (GiST)
* B-Trees impose strict 1-dimensional ordering ($k_1 < k_2$). Non-scalar domains—such as spatial geometries, polygon intersections, and continuous time intervals—lack a single scalar ordering.
* **GiST** is an extensible tree index framework. Instead of keys, GiST nodes store **predicates** that hold true for all items below that node (bounding boxes, range hulls).
* *Operator in SeatSync:* The overlap operator `&&` on `tstzrange` is supported via GiST with `btree_gist`:
  $$\text{Interval}_1 \ \&\& \ \text{Interval}_2 \iff \max(\text{start}_1, \text{start}_2) < \min(\text{end}_1, \text{end}_2)$$

### 2.3 Generalized Inverted Index (GIN)
* An inverted index maps individual words/tokens to the list of records containing them (a posting list).
* In PostgreSQL, **GIN** indexes composite items (arrays, JSONB documents, `tsvector` full-text search columns).
* *Structure:* A B-tree of distinct terms, where each leaf points to a posting tree of matching row TIDs.
* *Complexity:* Finding rows matching `token1 & token2` requires a fast intersection of posting lists.

---

## 3. Query Optimization and Execution Plans

The Query Optimizer translates SQL (declarative relational calculus) into an optimal physical execution plan (relational algebra operators).

### 3.1 Cost Model
The PostgreSQL cost model estimates execution cost in arbitrary units normalized to single sequential page fetches:
$$\text{Total Cost} = (N_{\text{seq}} \times \text{seq\_page\_cost}) + (N_{\text{rnd}} \times \text{random\_page\_cost}) + (N_{\text{cpu}} \times \text{cpu\_tuple\_cost}) + (N_{\text{oper}} \times \text{cpu\_operator\_cost})$$
Defaults:
- `seq_page_cost = 1.0`
- `random_page_cost = 4.0` (accounts for disk rotational delay / seek times)
- `cpu_tuple_cost = 0.01`

### 3.2 Join Algorithms
1. **Nested Loop Join:** For each row in outer relation, scan inner relation. Ideal if outer relation is small and inner relation has an index on the join key ($\mathcal{O}(M \times \log N)$).
2. **Hash Join:** Scans inner relation and constructs an in-memory hash table on the join attribute, then scans outer relation to probe the hash table ($\mathcal{O}(M + N)$). Ideal for large unsorted sets.
3. **Merge Join:** Both relations are sorted on the join key and scanned concurrently like a 2-way merge ($\mathcal{O}(M \log M + N \log N + M + N)$).

### 3.3 Interpreting EXPLAIN ANALYZE Output
* **Planning Time:** Milliseconds spent by the optimizer generating and costing candidate tree paths.
* **Execution Time:** True wall-clock execution time excluding network transit to client.
* **Scan Types:**
  - `Seq Scan on table`: Reads every page in heap.
  - `Index Scan using index_name`: Reads index pages to get TIDs, then fetches matching heap pages.
  - `Index Only Scan`: All requested columns are present in the index itself (no heap fetches).
  - `Bitmap Index Scan + Bitmap Heap Scan`: Constructs an in-memory bitmap of matching pages, sorting them sequentially before reading to turn random disk I/O into sequential I/O.

