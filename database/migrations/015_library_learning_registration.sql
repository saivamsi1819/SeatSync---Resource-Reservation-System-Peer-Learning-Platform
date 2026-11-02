-- Peer-learning is a small, library-only, first-come-first-served activity.
ALTER TABLE learning_listings DROP CONSTRAINT learning_listings_library_capacity;
ALTER TABLE learning_listings
  ADD CONSTRAINT learning_listings_library_capacity CHECK (max_participants BETWEEN 1 AND 4);
ALTER TABLE learning_listings
  ADD COLUMN start_time TIMESTAMPTZ,
  ADD COLUMN end_time TIMESTAMPTZ,
  ADD CONSTRAINT learning_listings_time_order CHECK (start_time IS NULL OR (end_time IS NOT NULL AND end_time > start_time));

CREATE OR REPLACE FUNCTION validate_library_registration()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_capacity INTEGER; v_taken INTEGER; v_teacher BIGINT; v_status listing_status;
BEGIN
  SELECT max_participants, teacher_id, status INTO v_capacity, v_teacher, v_status
  FROM learning_listings WHERE listing_id=NEW.listing_id FOR UPDATE;
  IF NOT FOUND OR v_status <> 'published' THEN RAISE EXCEPTION 'This learning event is not open.' USING ERRCODE='23514'; END IF;
  IF NEW.learner_id = v_teacher THEN RAISE EXCEPTION 'Teachers cannot register for their own learning event.' USING ERRCODE='23514'; END IF;
  IF NEW.status = 'accepted' THEN
    SELECT count(*) INTO v_taken FROM learning_requests WHERE listing_id=NEW.listing_id AND status='accepted' AND request_id <> COALESCE(NEW.request_id,0);
    IF v_taken >= v_capacity THEN RAISE EXCEPTION 'This library learning event is full.' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_validate_library_registration
  BEFORE INSERT OR UPDATE OF listing_id, learner_id, status ON learning_requests
  FOR EACH ROW EXECUTE FUNCTION validate_library_registration();
