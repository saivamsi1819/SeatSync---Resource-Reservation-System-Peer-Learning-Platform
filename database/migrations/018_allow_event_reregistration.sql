-- ============================================================================
-- 018_allow_event_reregistration.sql
--
-- Allow a user to re-register for an event after cancelling or being refunded,
-- while still enforcing at most one active registration per leader per event.
-- ============================================================================

ALTER TABLE event_registrations
    DROP CONSTRAINT IF EXISTS event_registrations_one_per_leader;

DROP INDEX IF EXISTS event_registrations_one_active_per_leader;
CREATE UNIQUE INDEX event_registrations_one_active_per_leader
    ON event_registrations (reservation_id, leader_user_id)
    WHERE status IN ('pending_payment', 'confirmed');
