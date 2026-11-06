# DBMS Theory 01: The Relational Model, Keys, and Schema Integrity

This document provides formal foundational theoretical notes on Codd's Relational Model, keys, schemas, and relational integrity constraints as implemented and proven in **SeatSync**.

---

## 1. Mathematical Foundations of the Relational Model

The relational model, introduced by Edgar F. Codd in 1970, models data mathematically as mathematical relations over domains.

### 1.1 Domains, Tuples, and Relations
* **Domain ($D$):** A domain is a set of atomic values. An atomic value is non-decomposable with respect to the relational algebra.
  - In SeatSync: $D_{\text{role}} = \{\text{'student'}, \text{'admin'}\}$.
* **Relation Schema ($R$):** Denoted $R(A_1: D_1, A_2: D_2, \dots, A_n: D_n)$, consisting of a relation name $R$ and an ordered list of attributes $A_i$ associated with domain $D_i$.
  - The **degree (or arity)** of relation schema $R$ is $n$ (the number of attributes).
* **Relation Instance ($r(R)$):** A relation instance of schema $R$ is a finite subset of the Cartesian product of the domains:
  $$r(R) \subseteq D_1 \times D_2 \times \dots \times D_n$$
* **Tuple ($t$):** An element $t \in r(R)$ is an ordered list of $n$ values $\langle v_1, v_2, \dots, v_n \rangle$, where each $v_i \in D_i$ (or $v_i$ is `NULL` if permitted by constraints).
  - The **cardinality** of relation instance $r$ is $|r|$ (the number of tuples).

---

## 2. Formal Theory of Keys

### 2.1 Super Key
Let $R$ be a relation schema with attribute set $U = \{A_1, A_2, \dots, A_n\}$.  
A subset of attributes $K \subseteq U$ is a **super key** of $R$ if for any legal relation instance $r(R)$, no two distinct tuples $t_1, t_2 \in r(R)$ have identical values for all attributes in $K$:
$$\forall t_1, t_2 \in r(R), \quad t_1 \ne t_2 \implies t_1[K] \ne t_2[K]$$

### 2.2 Candidate Key
A subset of attributes $K \subseteq U$ is a **candidate key** if it satisfies two distinct criteria:
1. **Uniqueness:** $K$ is a super key of $R$.
2. **Minimality (Irreducibility):** No proper subset $K' \subset K$ is a super key. That is, removing any single attribute from $K$ destroys the uniqueness property:
   $$\forall A \in K, \quad (K \setminus \{A\}) \text{ is not a super key}$$

### 2.3 Primary Key and Alternate Keys
* **Primary Key ($PK$):** Exactly one candidate key arbitrarily or architecturally selected by the database designer to identify tuples in the relation.
* **Alternate Keys ($AK$):** All candidate keys not chosen as the primary key.
* **Prime Attributes:** An attribute $A \in U$ is called *prime* if it is a member of *at least one* candidate key of $R$. Otherwise, $A$ is *non-prime*.

### 2.4 Concrete Example in SeatSync: The `users` Relation
Consider the relation schema:
$$\text{users}(\underline{\text{user\_id}}, \text{full\_name}, \text{email}, \text{password\_hash}, \text{role}, \text{roll\_number})$$

* Candidate Keys:
  1. $K_1 = \{\text{user\_id}\}$ (surrogate primary key)
  2. $K_2 = \{\text{email}\}$ (natural alternate key)
  3. $K_3 = \{\text{roll\_number}\}$ (natural alternate key for students)
* Prime Attributes: $\{\text{user\_id}, \text{email}, \text{roll\_number}\}$
* Non-prime Attributes: $\{\text{full\_name}, \text{password\_hash}, \text{role}\}$

---

## 3. Relational Integrity Constraints

Relational database systems enforce three principal classes of structural constraints:

### 3.1 Domain Constraints
Domain constraints specify that the value of each attribute $A$ must be an atomic element from the physical domain $\text{dom}(A)$.
- Enforced in SQL via:
  - Strong typing: `BIGINT`, `TIMESTAMPTZ`, `VARCHAR(100)`, `INTEGER`.
  - CHECK constraints:
    ```sql
    CONSTRAINT users_role_check CHECK (role IN ('student', 'admin'))
    ```

### 3.2 Entity Integrity Constraint
The **Entity Integrity Rule** dictates that no primary key value may be null:
$$\forall t \in r(R), \quad \forall A \in PK(R), \quad t[A] \ne \text{NULL}$$
*Reasoning:* The primary key is used to identify individual real-world entities. A null primary key implies an entity cannot be identified, creating dangling references.
*PostgreSQL implementation:* A `PRIMARY KEY` constraint automatically injects `NOT NULL` on all constituent columns.

### 3.3 Referential Integrity Constraint (Foreign Keys)
Let $R_1$ and $R_2$ be two relation schemas. A set of attributes $FK \subseteq R_1$ is a **foreign key** of $R_1$ referencing $R_2$ if:
1. The attributes in $FK$ have the same domain as the primary key $PK(R_2)$.
2. For any tuple $t_1 \in r_1(R_1)$, either $t_1[FK]$ is `NULL` (if permitted), or there exists a tuple $t_2 \in r_2(R_2)$ such that:
   $$t_1[FK] = t_2[PK(R_2)]$$

#### Referential Actions on Mutation
When a referenced tuple $t_2 \in r_2$ is deleted or updated, referential integrity requires deterministic actions:
1. **CASCADE:** Deleting $t_2$ automatically deletes all referencing tuples $t_1$.  
   *SeatSync:* `resource_images` cascades on `resources` deletion.
2. **RESTRICT / NO ACTION:** Prevents deletion of $t_2$ if any referencing tuple $t_1$ exists.  
   *SeatSync:* `reservations` restricts deletion of `resources` to preserve audit history.
3. **SET NULL:** Sets $t_1[FK] \leftarrow \text{NULL}$.  
   *SeatSync:* `audit_logs.actor_user_id` sets null upon user account deletion to retain audit logs.

---

## 4. Surrogate vs Natural Keys

| Dimension | Natural Key (e.g., `roll_number`) | Surrogate Key (e.g., `user_id BIGINT`) |
|---|---|---|
| **Definition** | An attribute that already exists in the real-world domain. | An artificially generated numeric identifier with no business meaning. |
| **Stability** | Vulnerable to real-world policy changes (e.g., institution changing roll formats). | 100% immutable throughout the database lifetime. |
| **Join Efficiency** | String comparisons in composite foreign keys consume more memory and CPU. | 64-bit integer comparisons optimize B-tree index traversal and cache locality. |
| **SeatSync Strategy** | Retained with `UNIQUE` constraints to enforce institutional business rules. | Used as internal Primary Keys across all major tables. |

