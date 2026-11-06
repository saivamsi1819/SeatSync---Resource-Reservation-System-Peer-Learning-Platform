# DBMS Documentation 01: Entity-Relationship (ER) Model and Schema Architecture

This document provides the formal conceptual Entity-Relationship (ER) specification for **SeatSync**, including Crow's Foot ER diagrams, entity dictionary, relationship cardinalities, and foreign key mappings.

---

## 1. Visual Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    USERS ||--o{ RESERVATIONS : "submits"
    USERS ||--o{ LEARNING_LISTINGS : "hosts"
    USERS ||--o{ LEARNING_REQUESTS : "attends"
    USERS ||--o{ EQUIPMENT_LOANS : "borrows"
    USERS ||--o{ USER_SESSIONS : "holds"
    USERS ||--o{ AUDIT_LOGS : "causes"
    USERS ||--o{ NOTIFICATIONS : "receives"

    RESOURCES ||--o{ RESERVATIONS : "allocated_for"
    RESOURCES ||--o{ RESOURCE_IMAGES : "has_photo"
    RESOURCES ||--o{ RESOURCE_AMENITIES : "equipped_with"
    RESOURCES ||--o{ MAINTENANCE_WINDOWS : "scheduled_in"

    AMENITIES ||--o{ RESOURCE_AMENITIES : "included_in"

    RESERVATIONS ||--o| LEARNING_LISTINGS : "hosts_event"
    RESERVATIONS ||--o{ EVENT_REGISTRATIONS : "registered_in"

    EVENT_REGISTRATIONS ||--o{ REGISTRATION_MEMBERS : "consists_of"
    EVENT_REGISTRATIONS ||--o{ FEE_TRANSACTIONS : "settled_via"

    FEE_TRANSACTIONS ||--o{ FEE_TRANSACTION_EVENTS : "logged_in"

    EQUIPMENT ||--o{ EQUIPMENT_LOANS : "loaned_via"

    SKILLS ||--o{ LEARNING_LISTINGS : "categorized_by"
    LEARNING_LISTINGS ||--o{ LEARNING_REQUESTS : "receives_learners"

    USERS {
        bigint user_id PK
        varchar email UK
        varchar roll_number UK
        varchar full_name
        varchar first_name
        varchar last_name
        varchar role
        varchar department
        integer admission_year
        varchar program_code
        timestamptz created_at
    }

    RESOURCES {
        integer resource_id PK
        varchar code UK
        varchar name
        varchar block_code
        integer floor
        varchar kind
        integer capacity
        integer min_occupancy
        boolean is_active
        boolean data_verified
        text description
    }

    RESERVATIONS {
        bigint reservation_id PK
        integer resource_id FK
        bigint user_id FK
        varchar title
        varchar purpose
        timestamptz start_time
        timestamptz end_time
        timestamptz buffer_end
        integer expected_attendees
        varchar status
        text cancellation_reason
    }

    MAINTENANCE_WINDOWS {
        integer maintenance_id PK
        integer resource_id FK
        timestamptz start_time
        timestamptz end_time
        text reason
    }

    EQUIPMENT {
        integer equipment_id PK
        varchar code UK
        varchar name
        varchar category
        integer total_quantity
        integer available_quantity
        boolean is_active
    }

    EQUIPMENT_LOANS {
        bigint loan_id PK
        integer equipment_id FK
        bigint user_id FK
        integer quantity
        timestamptz borrowed_at
        timestamptz due_at
        timestamptz returned_at
        varchar status
    }

    LEARNING_LISTINGS {
        bigint listing_id PK
        bigint teacher_id FK
        integer skill_id FK
        bigint reservation_id FK
        varchar title
        text description
        timestamptz start_time
        timestamptz end_time
        integer capacity
        integer registered_count
        varchar status
        tsvector search_vector
    }

    FEE_TRANSACTIONS {
        bigint transaction_id PK
        bigint registration_id FK
        varchar idempotency_key UK
        integer amount_paise
        varchar currency
        varchar provider
        varchar status
        timestamptz created_at
    }
```

---

## 2. Entity Dictionary

### 2.1 Strong (Regular) Entities
1. **USERS:** Represents authenticated campus actors (students and administrator). Identified by natural candidate keys `roll_number` and `email`, plus surrogate PK `user_id`.
2. **RESOURCES:** Physical rooms, computer labs, workshops, and seminar halls across campus blocks (AD, CS, EC, ME).
3. **AMENITIES:** Campus facility features (e.g., Projector, Central AC, Gigabit Ethernet, Workstation Cluster, High-voltage 3-Phase).
4. **EQUIPMENT:** Portable institutional laboratory hardware (Digital Oscilloscope, Microcontroller Dev Kits, Soldering Stations).
5. **SKILLS:** Standard peer-learning taxonomy (Algorithms, Database Systems, Linux Kernels, Embedded Systems, Verilog).

### 2.2 Weak / Dependent Entities & Transactional Ledgers
1. **RESERVATIONS:** Represents a booked slot for a resource by a user. Dependent on `RESOURCES` and `USERS`.
2. **MAINTENANCE_WINDOWS:** Scheduled facilities maintenance blocking normal reservations. Dependent on `RESOURCES`.
3. **EQUIPMENT_LOANS:** Historical and active borrow ledger tracking hardware checked out by students.
4. **LEARNING_LISTINGS:** Peer study or seminar listing published by a student/instructor.
5. **FEE_TRANSACTIONS:** Financial transaction ledger recording payments in paise with unique idempotency keys.
6. **AUDIT_LOGS:** Append-only log recording all actor mutations with JSONB differential state.

### 2.3 Associative Relations (Many-to-Many Junctions)
1. **RESOURCE_AMENITIES:** Junction table modeling $M:N$ between `RESOURCES` and `AMENITIES`. Primary Key is composite: `(resource_id, amenity_id)`.
2. **LEARNING_REQUESTS:** Junction recording learner registrations for peer-learning sessions. Composite uniqueness on `(listing_id, learner_id)`.
3. **REGISTRATION_MEMBERS:** Individual team members registered for group campus events.

---

## 3. Relationship Cardinalities and Participation

| Relationship | Entities Involved | Cardinality | Participation | Foreign Key & Constraint Action |
|---|---|---|---|---|
| **Resource Amenities** | `RESOURCES` : `AMENITIES` | $M : N$ | Total (on junction) | Composite PK `(resource_id, amenity_id)`, CASCADE on delete |
| **User Reservations** | `USERS` : `RESERVATIONS` | $1 : N$ | Optional : Mandatory | `reservations.user_id`, `ON DELETE RESTRICT` |
| **Resource Reservations** | `RESOURCES` : `RESERVATIONS` | $1 : N$ | Optional : Mandatory | `reservations.resource_id`, `ON DELETE RESTRICT` |
| **Resource Images** | `RESOURCES` : `RESOURCE_IMAGES` | $1 : N$ | Optional : Mandatory | `resource_images.resource_id`, `ON DELETE CASCADE` |
| **Equipment Loans** | `USERS` : `EQUIPMENT_LOANS` | $1 : N$ | Optional : Mandatory | `equipment_loans.user_id`, `ON DELETE RESTRICT` |
| **Equipment Inventory** | `EQUIPMENT` : `EQUIPMENT_LOANS` | $1 : N$ | Optional : Mandatory | `equipment_loans.equipment_id`, `ON DELETE RESTRICT` |
| **Event Transactions** | `REGISTRATIONS` : `FEE_TRANSACTIONS` | $1 : N$ | Optional : Mandatory | `fee_transactions.registration_id`, `ON DELETE RESTRICT` |
| **Audit Causality** | `USERS` : `AUDIT_LOGS` | $1 : N$ | Optional : Optional | `audit_logs.actor_user_id`, `ON DELETE SET NULL` |

---

## 4. Architectural Highlights of the ER Design

1. **Composite Primary Keys for Junction Tables:**
   `resource_amenities` has no meaningless synthetic ID; `(resource_id, amenity_id)` serves as minimal composite primary key, preventing duplicate assignment at the database engine level.
2. **Polymorphic Metadata via JSONB:**
   `audit_logs.details` uses binary JSONB indexed by a GIN index. This avoids EAV (Entity-Attribute-Value) anti-patterns while preserving full queryability of state changes.
3. **Immutability and Append-Only Design:**
   Ledgers (`fee_transactions`, `audit_logs`, `fee_transaction_events`) have triggers forbidding arbitrary `UPDATE` or premature `DELETE` operations.

