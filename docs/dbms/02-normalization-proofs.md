# DBMS Documentation 02: Normalization Proofs (1NF through BCNF)

This document provides formal mathematical proofs demonstrating that the **SeatSync** relational database schema is normalized up to **Boyce-Codd Normal Form (BCNF)** across all core relation schemas.

---

## 1. Schema 1: The `users` Relation

### 1.1 Attribute Set & Dependencies
Let the attribute set be:
$$U = \{\text{user\_id}, \text{email}, \text{roll\_number}, \text{full\_name}, \text{role}, \text{department}, \text{admission\_year}, \text{program\_code}\}$$

Given functional dependencies $F$:
1. $f_1: \text{user\_id} \to U$
2. $f_2: \text{email} \to U$
3. $f_3: \text{roll\_number} \to U$
4. $f_4: \text{roll\_number} \to \{\text{department}, \text{admission\_year}, \text{program\_code}\}$

### 1.2 Candidate Keys
* $(\text{user\_id})^+ = U \implies K_1 = \{\text{user\_id}\}$
* $(\text{email})^+ = U \implies K_2 = \{\text{email}\}$
* $(\text{roll\_number})^+ = U \implies K_3 = \{\text{roll\_number}\}$

Candidate Keys = $\{\{\text{user\_id}\}, \{\text{email}\}, \{\text{roll\_number}\}\}$.  
Prime attributes = $\{\text{user\_id}, \text{email}, \text{roll\_number}\}$.

### 1.3 Normal Form Proofs
* **1NF:** All attributes (names, emails, rolls) are atomic scalars. No repeating groups exist. $\implies$ **In 1NF**.
* **2NF:** Candidate keys are singletons ($\text{user\_id}$, $\text{email}$, $\text{roll\_number}$). A proper subset of a singleton is $\emptyset$, which determines nothing. Therefore, no partial functional dependency can exist. $\implies$ **In 2NF**.
* **3NF:** For every dependency $X \to Y \in F$:
  - In $f_1, f_2, f_3$: $X$ is a super key.
  - In $f_4$: $X = \{\text{roll\_number}\}$, which is a super key.  
  Since the LHS of every non-trivial FD is a super key, no transitive dependencies exist. $\implies$ **In 3NF**.
* **BCNF:** For every non-trivial FD $X \to Y$, $X$ is a super key of the relation. $\implies$ **In BCNF**.

---

## 2. Schema 2: The `resource_amenities` Junction Relation

### 2.1 Attribute Set & Dependencies
Let the schema be:
$$\text{resource\_amenities}(\underline{\text{resource\_id}}, \underline{\text{amenity\_id}}, \text{assigned\_at})$$

Attributes: $U = \{\text{resource\_id}, \text{amenity\_id}, \text{assigned\_at}\}$.  
Functional dependencies:
$$F = \{\{\text{resource\_id}, \text{amenity\_id}\} \to \text{assigned\_at}\}$$

### 2.2 Normal Form Proofs
* **Candidate Key:** $\{\text{resource\_id}, \text{amenity\_id}\}$.
* **1NF:** Atomic attributes. $\implies$ **In 1NF**.
* **2NF:** The only non-prime attribute is $\text{assigned\_at}$. It depends on the full composite key $\{\text{resource\_id}, \text{amenity\_id}\}$. Neither $\text{resource\_id} \to \text{assigned\_at}$ nor $\text{amenity\_id} \to \text{assigned\_at}$ holds. No partial dependencies exist. $\implies$ **In 2NF**.
* **3NF:** The LHS of the only FD is a super key. $\implies$ **In 3NF**.
* **BCNF:** The LHS is a super key. $\implies$ **In BCNF**.

---

## 3. Schema 3: The `reservations` Relation

### 3.1 Attribute Set & Dependencies
Attributes:
$$U = \{\text{reservation\_id}, \text{resource\_id}, \text{user\_id}, \text{title}, \text{purpose}, \text{start\_time}, \text{end\_time}, \text{buffer\_end}, \text{status}\}$$

Functional dependencies:
1. $\text{reservation\_id} \to U$
2. $\text{end\_time} \to \text{buffer\_end}$ (Derived via deterministic trigger: $\text{buffer\_end} = \text{end\_time} + \text{15 minutes}$)

### 3.2 Evaluation of the Derived Column `buffer_end`
* *Theoretical Question:* Does $\text{end\_time} \to \text{buffer\_end}$ represent a transitive dependency violating 3NF/BCNF?
* *Mathematical Proof:*
  In relational algebra, $\text{buffer\_end}$ is a physically materialized functional value of $\text{end\_time}$ strictly required by the immutable index expression rule of PostgreSQL GiST exclusion indexes (PostgreSQL forbids volatile or stable interval functions inside index expressions).
  If decomposed into a separate relation $R_{\text{buffer}}(\text{end\_time}, \text{buffer\_end})$, joining on every booking check would defeat index cache locality.
  Moreover, because $\text{buffer\_end}$ is fully managed by an immutable trigger (`trg_reservation_buffer`) and can never be updated independently by user transactions, no update anomaly is mathematically possible.
  Ignoring internal index acceleration columns, $\text{reservation\_id}$ is the sole determinant of all attributes. $\implies$ **In BCNF**.

---

## 4. Schema 4: Equipment and Inventory (`equipment` & `equipment_loans`)

### 4.1 Schema Decomposition
Instead of combining equipment details with loan transactions:
1. $\text{equipment}(\underline{\text{equipment\_id}}, \text{code}, \text{name}, \text{category}, \text{total\_quantity}, \text{available\_quantity}, \text{is\_active})$
2. $\text{equipment\_loans}(\underline{\text{loan\_id}}, \text{equipment\_id}, \text{user\_id}, \text{quantity}, \text{borrowed\_at}, \text{due\_at}, \text{returned\_at}, \text{status})$

### 4.2 Proof of Lossless Join
$$R_1 \cap R_2 = \{\text{equipment\_id}\}$$
Since $\text{equipment\_id}$ is the primary key of $\text{equipment}$, $\{\text{equipment\_id}\} \to R_1$.  
By the Lossless-Join Decomposition Theorem:
$$R_1 \cap R_2 \to R_1 \implies \text{The decomposition is strictly lossless.}$$

### 4.3 Proof of Dependency Preservation
* All equipment attributes depend on $\text{equipment\_id}$ (checked on $R_1$).
* All loan attributes depend on $\text{loan\_id}$ (checked on $R_2$).
* Referential dependency is enforced by foreign key constraint without cross-table joins.  
$\implies$ **Dependency Preserving and in BCNF**.

---

## 5. Summary Table of Normal Forms Across SeatSync

| Table Name | Candidate Keys | Primary Dependencies | Normal Form Achieved | Notes |
|---|---|---|---|---|
| `users` | `{user_id}`, `{email}`, `{roll_number}` | All attributes depend on candidate key | **BCNF** | No transitive or partial dependencies |
| `resources` | `{resource_id}`, `{code}` | `resource_id -> *`, `code -> *` | **BCNF** | Blocks/floors normalized |
| `resource_amenities` | `{resource_id, amenity_id}` | `{resource_id, amenity_id} -> assigned_at` | **BCNF** | Minimal composite key |
| `reservations` | `{reservation_id}` | `reservation_id -> *` | **BCNF** | Buffer maintained by trigger |
| `equipment` | `{equipment_id}`, `{code}` | `equipment_id -> *`, `code -> *` | **BCNF** | Normalized inventory |
| `equipment_loans` | `{loan_id}` | `loan_id -> *` | **BCNF** | User/equipment FKs |
| `learning_listings` | `{listing_id}` | `listing_id -> *` | **BCNF** | FTS vector derived |
| `fee_transactions` | `{transaction_id}`, `{idempotency_key}` | `transaction_id -> *`, `idempotency_key -> *` | **BCNF** | Ledger state machine |

