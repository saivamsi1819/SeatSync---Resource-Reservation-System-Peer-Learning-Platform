# DBMS Theory 03: Transactions, Concurrency Control, and Two-Phase Locking (2PL)

This document provides formal theory on database transactions, ACID guarantees, concurrent schedules, serializability theory, locking mechanisms, and deadlock handling.

---

## 1. The Transaction Concept and ACID Properties

A **transaction** is a logical unit of database processing that includes one or more database access operations (read, write, insert, delete).

### 1.1 The ACID Framework

1. **Atomicity (All-or-Nothing Property):**
   A transaction is an indivisible unit. Either all of its operations are executed to completion and committed, or none of them are reflected in the database.
   - *State Transition:* $\text{Active} \to \text{Partially Committed} \to \text{Committed}$ OR $\text{Active} \to \text{Failed} \to \text{Aborted}$.
   - *Recovery mechanism:* Write-Ahead Logging (WAL) and undo logs.

2. **Consistency (Preservation of Invariants):**
   A transaction must transition the database from one valid state satisfying all structural and semantic integrity constraints to another valid state.
   - *Enforcement:* Schema constraints (PK, FK, CHECK, EXCLUSION) and triggers.

3. **Isolation (Concurrency Shield):**
   The execution of a transaction must not be interfered with by any other concurrently executing transactions. The intermediate state of a transaction must remain invisible to other transactions.
   - *Mechanism:* Lock-based protocols, Timestamp ordering, and Multi-Version Concurrency Control (MVCC).

4. **Durability (Survivability):**
   Once a transaction has committed, its updates survive permanently in the database, even in the event of system crash, power outage, or hardware failure.
   - *Mechanism:* Redo logs in non-volatile storage (WAL `fsync`).

---

## 2. Schedules and Serializability

### 2.1 Schedule Definition
A **schedule (or history)** $S$ of $n$ transactions $\{T_1, T_2, \dots, T_n\}$ is an ordering of the operations of the transactions subject to the constraint that for each transaction $T_i \in S$, the operations of $T_i$ appear in $S$ in the same order as in $T_i$.

### 2.2 Conflicting Operations
Two operations $o_i$ and $o_j$ in a schedule $S$ are in **conflict** if and only if:
1. They belong to different transactions ($T_i \ne T_j$).
2. They access the exact same data item $Q$.
3. At least one of the operations is a write operation ($\text{write}(Q)$).

Three conflict types:
* **Read-Write Conflict ($r_i(Q), w_j(Q)$):** Non-repeatable read / unrepeatable read.
* **Write-Read Conflict ($w_i(Q), r_j(Q)$):** Dirty read.
* **Write-Write Conflict ($w_i(Q), w_j(Q)$):** Lost update / blind write.

### 2.3 Conflict Serializability
A schedule $S$ is **conflict serializable** if it is conflict equivalent to some serial schedule $S'$.  
Two schedules are conflict equivalent if the order of any two conflicting operations is identical in both schedules.

#### Precedence Graph (Serialization Graph) Method
Construct a directed graph $G = (V, E)$:
* $V$: Each committed transaction $T_i$ is a vertex.
* $E$: Directed edge $T_i \to T_j$ exists if an operation of $T_i$ precedes and conflicts with an operation of $T_j$.

$$\textbf{Conflict Serializability Theorem:}$$
$$\text{A schedule } S \text{ is conflict serializable} \iff \text{its Precedence Graph } G(S) \text{ contains no directed cycles.}$$

---

## 3. Concurrency Control Protocols

### 3.1 Two-Phase Locking (2PL)
Under 2PL, every transaction must execute in two distinct, non-overlapping phases:
1. **Growing Phase:** The transaction may acquire locks of any mode, but may **not release** any locks.
2. **Shrinking Phase:** The transaction may release locks, but may **not acquire** any new locks.

*Lock Point:* The instant when the transaction acquires its final lock.

$$\textbf{Theorem:}$$
$$\text{Every schedule produced by a 2PL protocol is conflict serializable.}$$

### 3.2 Variants of 2PL

* **Basic 2PL:** Allows locks to be released before transaction commit during the shrinking phase. Vulnerable to **cascading rollbacks** (dirty reads of data released before commit).
* **Strict 2PL (S2PL):** All exclusive (X) locks acquired by a transaction must be held until after the transaction commits or aborts.
  - *Advantage:* Guarantees **strict schedules** (no cascading aborts, easy recovery).
* **Rigorous 2PL (R2PL):** **All** locks (both Shared S and Exclusive X) must be held until commit/abort.
  - *Advantage:* Produces schedules whose serial order matches transaction commit order.

---

## 4. Deadlock Theory

A **deadlock** occurs when two or more transactions are in a simultaneous wait state, each waiting for a lock held by another transaction in the set.

### 4.1 Necessary Conditions for Deadlock (Coffman Conditions)
1. Mutual Exclusion.
2. Hold and Wait.
3. No Preemption.
4. Circular Wait.

### 4.2 Handling Deadlocks in Modern DBMS
1. **Deadlock Prevention:**
   - Pre-ordering of data items: Transactions must acquire locks in a predetermined global order (e.g., in SeatSync: lock Resource before Listing before Session).
   - Timestamp schemes: Wait-Die (non-preemptive) or Wound-Wait (preemptive).
2. **Deadlock Detection and Recovery:**
   - Wait-For Graph (WFG): Directed graph where $T_i \to T_j$ indicates $T_i$ is waiting for $T_j$ to release a lock.
   - Cycle detection: Background thread runs periodically (in PostgreSQL: `deadlock_timeout = 1s`). If a cycle is detected, one transaction is selected as the victim, aborted, and rolled back with SQLSTATE `40P01`.
   - *Application-level recovery:* SeatSync's `withTransaction` library automatically catches `40P01` and retries up to 3 times with exponential backoff and jitter.

