-- A room reservation can be published as a campus event. Small peer-study offers
-- meet in the library; larger teaching belongs in a booked classroom/lab event.
ALTER TABLE reservations
  ADD COLUMN is_public_event BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE learning_listings
  ADD COLUMN venue VARCHAR(20) NOT NULL DEFAULT 'library',
  ADD CONSTRAINT learning_listings_library_only CHECK (venue = 'library'),
  ADD CONSTRAINT learning_listings_library_capacity CHECK (max_participants <= 10);

CREATE INDEX reservations_public_events_idx
  ON reservations (start_time, resource_id)
  WHERE is_public_event = TRUE AND status = 'confirmed';

COMMENT ON COLUMN reservations.is_public_event IS
  'True when the organizer publishes this booked room/lab slot for campus registration.';
COMMENT ON COLUMN learning_listings.venue IS
  'Peer-study listings are library-based and limited to ten learners; larger teaching uses a public room event.';
