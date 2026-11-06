# DBMS Theory 02: Functional Dependencies and Normalization Theory

This document details the rigorous mathematical theory of Functional Dependencies (FDs), Armstrong’s Axioms, Attribute Closure, Normal Forms (1NF through BCNF), and Decomposition Algorithms.

---

## 1. Functional Dependencies (FDs)

### 1.1 Formal Definition
Let $R$ be a relation schema, and let $X, Y \subseteq R$.  
A **functional dependency**, denoted $X \to Y$ (read "$X$ functionally determines $Y$"), is a constraint on all possible legal relation instances $r(R)$ such that for every pair of tuples $t_1, t_2 \in r(R)$:
$$t_1[X] = t_2[X] \implies t_1[Y] = t_2[Y]$$

* **Trivial FD:** An FD $X \to Y$ is called *trivial* if $Y \subseteq X$.
* **Non-trivial FD:** An FD $X \to Y$ is called *non-trivial* if $Y \not\subseteq X$.
* **Completely Non-trivial FD:** An FD $X \to Y$ is *completely non-trivial* if $X \cap Y = \emptyset$.

---

## 2. Inference Rules: Armstrong's Axioms

Given a set of functional dependencies $F$, the closure of $F$, denoted $F^+$, is the set of all functional dependencies logically implied by $F$.  
Armstrong's Axioms are sound (they generate only valid FDs) and complete (they generate all valid FDs).

### 2.1 The Three Primary Axioms
1. **Axiom of Reflexivity:**
   $$\text{If } Y \subseteq X, \quad \text{then } X \to Y$$
2. **Axiom of Augmentation:**
   $$\text{If } X \to Y, \quad \text{then } XZ \to YZ \quad \forall Z \subseteq R$$
3. **Axiom of Transitivity:**
   $$\text{If } X \to Y \text{ and } Y \to Z, \quad \text{then } X \to Z$$

### 2.2 Derived Secondary Rules
* **Union Rule:** If $X \to Y$ and $X \to Z$, then $X \to YZ$.
* **Decomposition Rule:** If $X \to YZ$, then $X \to Y$ and $X \to Z$.
* **Pseudotransitivity Rule:** If $X \to Y$ and $WY \to Z$, then $WX \to Z$.

---

## 3. Attribute Closure Algorithm

The attribute closure of a set of attributes $X$ with respect to a set of functional dependencies $F$, denoted $X^+$, is the set of all attributes functionally determined by $X$ under $F$.

### Algorithm: Compute $X^+$ under $F$
```
Input: Set of attributes X, set of functional dependencies F
Output: X+

1. result := X;
2. repeat
3.    for each FD (Y -> Z) in F do
4.       if Y ⊆ result then
5.          result := result ∪ Z;
6. until result does not change;
7. return result;
```

* **Candidate Key Test using Attribute Closure:**
  A set $K$ is a super key of $R$ if and only if $K^+ = R$.  
  $K$ is a candidate key if $K^+ = R$ and $\forall A \in K, (K \setminus \{A\})^+ \ne R$.

---

## 4. Normal Forms

Database normalization is the systematic technique of decomposing relation schemas to eliminate data redundancy, update anomalies, insertion anomalies, and deletion anomalies.

### 4.1 First Normal Form (1NF)
A relation schema $R$ is in **1NF** if and only if:
1. Every attribute domain contains only atomic (indivisible) values.
2. There are no repeating groups, multi-valued attributes, or nested relations.

*SeatSync Compliance:* In legacy systems, amenities might be stored as `amenities TEXT = 'Wi-Fi, AC, Projector'`. SeatSync strictly normalizes this into a junction relation `resource_amenities(resource_id, amenity_id)`.

### 4.2 Second Normal Form (2NF)
A relation schema $R$ is in **2NF** if and only if:
1. It is in 1NF.
2. Every non-prime attribute is **fully functionally dependent** on every candidate key. That is, there are no **partial dependencies**:
   $$\forall \text{ candidate key } K, \quad \forall A \notin K, \quad \forall K' \subset K, \quad K' \not\to A$$

### 4.3 Third Normal Form (3NF)
A relation schema $R$ is in **3NF** if and only if:
1. It is in 2NF.
2. For every non-trivial functional dependency $X \to A$ in $F^+$:
   - Either $X$ is a **super key** of $R$, **OR**
   - $A$ is a **prime attribute** (member of some candidate key).

*(Informally: "Every non-key attribute must depend on the key, the whole key, and nothing but the key, so help me Codd.")*

### 4.4 Boyce-Codd Normal Form (BCNF)
A relation schema $R$ is in **BCNF** if and only if:
For every non-trivial functional dependency $X \to A$ in $F^+$:
- **$X$ is a super key** of $R$.

*Distinction between 3NF and BCNF:* 3NF relaxes the super key requirement if the determined attribute $A$ is prime. BCNF eliminates this exception entirely, removing anomalies that arise from overlapping composite candidate keys.

---

## 5. Properties of Decompositions

When decomposing a schema $R$ into $\{R_1, R_2, \dots, R_k\}$:

### 5.1 Lossless-Join Decomposition
The decomposition must guarantee that joining the decomposed relations yields exactly the original relation without generating spurious tuples:
$$r = \Pi_{R_1}(r) \bowtie \Pi_{R_2}(r) \bowtie \dots \bowtie \Pi_{R_k}(r)$$

*Theorem (Binary Decomposition):* A decomposition of $R$ into $R_1$ and $R_2$ is lossless if and only if:
$$R_1 \cap R_2 \to R_1 \quad \text{or} \quad R_1 \cap R_2 \to R_2$$
The common attributes must form a super key of at least one of the decomposed schemas.

### 5.2 Dependency Preservation
A decomposition is dependency preserving if all functional dependencies in $F$ can be verified by checking constraints on individual decomposed relations without computing joins:
$$F^+ = (\Pi_{R_1}(F) \cup \Pi_{R_2}(F) \cup \dots \cup \Pi_{R_k}(F))^+$$

---

## 6. Summary Comparison Matrix

| Normal Form | Permitted Dependencies | Redundancy Level | Anomaly Freedom |
|---|---|---|---|
| **1NF** | Partial & Transitive permitted | High | Susceptible to all anomalies |
| **2NF** | Transitive permitted; no partial | Moderate | Susceptible to transitive anomalies |
| **3NF** | $X$ is super key OR $A$ is prime | Low | Dependency preserving, very rare edge anomalies |
| **BCNF** | $X$ must be super key | Zero functional redundancy | Completely free of FD-induced anomalies |

