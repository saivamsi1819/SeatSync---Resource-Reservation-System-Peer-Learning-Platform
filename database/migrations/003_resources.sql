-- ============================================================================
-- 003_resources.sql
-- Campus catalogue, amenities (M:N), images stored as BYTEA (BLOB demo),
-- equipment inventory, and maintenance windows.
-- ============================================================================

CREATE TYPE resource_kind AS ENUM ('classroom', 'lab', 'seminar_hall', 'workshop');
CREATE TYPE equipment_category AS ENUM ('electronics', 'mechanical', 'general');
CREATE TYPE loan_status AS ENUM ('active', 'returned', 'overdue');

-- ----------------------------------------------------------------------------
-- Amenities are normalised: a resource has many amenities, an amenity belongs
-- to many resources. No comma-separated lists (1NF demonstration).
-- ----------------------------------------------------------------------------
CREATE TABLE amenities (
    amenity_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(80) NOT NULL UNIQUE,
    category    VARCHAR(40) NOT NULL DEFAULT 'general'
);

CREATE TABLE resources (
    resource_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code            VARCHAR(24)  NOT NULL UNIQUE,
    name            VARCHAR(140) NOT NULL,
    block_code      VARCHAR(4)   REFERENCES blocks(block_code),
    floor           SMALLINT,
    kind            resource_kind NOT NULL,
    capacity        INTEGER      NOT NULL,
    min_occupancy   INTEGER      NOT NULL DEFAULT 1,
    description     TEXT         NOT NULL DEFAULT '',
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    data_verified   BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT resources_capacity_positive CHECK (capacity > 0),
    CONSTRAINT resources_min_occupancy_valid
        CHECK (min_occupancy >= 1 AND min_occupancy <= capacity),
    CONSTRAINT resources_floor_valid CHECK (floor IS NULL OR floor BETWEEN -2 AND 20)
);

CREATE INDEX resources_kind_active_idx ON resources (kind, is_active);
CREATE INDEX resources_block_idx ON resources (block_code);
CREATE INDEX resources_active_name_idx ON resources (is_active, name);

CREATE TRIGGER trg_resources_updated_at
    BEFORE UPDATE ON resources
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE resource_amenities (
    resource_id BIGINT NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE,
    amenity_id  BIGINT NOT NULL REFERENCES amenities(amenity_id) ON DELETE CASCADE,
    PRIMARY KEY (resource_id, amenity_id)
);

-- ----------------------------------------------------------------------------
-- Images are BLOBs. Kept out of `resources` so catalogue queries never read
-- megabytes of binary data. See ADR 0002.
-- ----------------------------------------------------------------------------
CREATE TABLE resource_images (
    image_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    resource_id  BIGINT      NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE,
    mime_type    VARCHAR(40) NOT NULL,
    image_data   BYTEA       NOT NULL,
    byte_size    INTEGER     GENERATED ALWAYS AS (octet_length(image_data)) STORED,
    alt_text     VARCHAR(200) NOT NULL DEFAULT '',
    is_primary   BOOLEAN     NOT NULL DEFAULT FALSE,
    uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT resource_images_mime_allowed
        CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT resource_images_size_limit
        CHECK (byte_size > 0 AND byte_size <= 5242880)
);

-- At most one primary image per resource.
CREATE UNIQUE INDEX resource_images_one_primary
    ON resource_images (resource_id)
    WHERE is_primary;

CREATE INDEX resource_images_resource_idx ON resource_images (resource_id);

-- ----------------------------------------------------------------------------
-- Equipment catalogue. `available_quantity` is decremented inside a
-- transaction with SELECT ... FOR UPDATE when a loan is created.
-- ----------------------------------------------------------------------------
CREATE TABLE equipment (
    equipment_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                VARCHAR(120) NOT NULL UNIQUE,
    category            equipment_category NOT NULL DEFAULT 'general',
    description         TEXT         NOT NULL DEFAULT '',
    total_quantity      INTEGER      NOT NULL,
    available_quantity  INTEGER      NOT NULL,
    is_active           BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT equipment_total_positive CHECK (total_quantity > 0),
    CONSTRAINT equipment_available_valid
        CHECK (available_quantity >= 0 AND available_quantity <= total_quantity)
);

CREATE TRIGGER trg_equipment_updated_at
    BEFORE UPDATE ON equipment
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE equipment_loans (
    loan_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipment_id  BIGINT NOT NULL REFERENCES equipment(equipment_id),
    user_id       BIGINT NOT NULL REFERENCES users(user_id),
    quantity      INTEGER NOT NULL,
    purpose       TEXT NOT NULL,
    status        loan_status NOT NULL DEFAULT 'active',
    borrowed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_at        TIMESTAMPTZ NOT NULL,
    returned_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT equipment_loans_quantity_positive CHECK (quantity > 0),
    CONSTRAINT equipment_loans_due_after_borrow CHECK (due_at > borrowed_at),
    CONSTRAINT equipment_loans_returned_consistent CHECK (
        (status = 'returned' AND returned_at IS NOT NULL)
        OR (status <> 'returned' AND returned_at IS NULL)
    )
);

CREATE INDEX equipment_loans_user_idx ON equipment_loans (user_id, borrowed_at DESC);
CREATE INDEX equipment_loans_active_idx
    ON equipment_loans (due_at)
    WHERE status <> 'returned';

-- ----------------------------------------------------------------------------
-- Maintenance windows. Overlapping maintenance for one resource is impossible
-- thanks to a second exclusion constraint.
-- ----------------------------------------------------------------------------
CREATE TABLE resource_maintenance (
    maintenance_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    resource_id     BIGINT      NOT NULL REFERENCES resources(resource_id),
    start_time      TIMESTAMPTZ NOT NULL,
    end_time        TIMESTAMPTZ NOT NULL,
    reason          TEXT        NOT NULL,
    created_by      BIGINT      REFERENCES users(user_id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT maintenance_time_order CHECK (end_time > start_time),
    CONSTRAINT maintenance_reason_present CHECK (length(trim(reason)) >= 5),
    CONSTRAINT no_overlapping_maintenance EXCLUDE USING gist (
        resource_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
    )
);

CREATE INDEX maintenance_resource_start_idx
    ON resource_maintenance (resource_id, start_time);
