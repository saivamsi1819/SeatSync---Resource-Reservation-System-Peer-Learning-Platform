const { z } = require('zod');

const purpose = z.enum(['event', 'workshop', 'club_activity', 'class', 'other']);

const createBookingSchema = z
  .object({
    resourceId: z.coerce.number().int().positive(),
    title: z.string().trim().min(3, 'Give the booking a title.').max(160),
    description: z
      .string()
      .trim()
      .min(20, 'Describe what the room will be used for (at least 20 characters).')
      .max(4000),
    purpose,
    expectedAttendees: z.coerce.number().int().positive().max(2000),
    startTime: z.string().min(10, 'Start time is required.'),
    endTime: z.string().min(10, 'End time is required.'),
    hasEntryFee: z.boolean().optional().default(false),
    entryFeeAmount: z.coerce.number().positive().max(100000).optional().nullable(),
    entryFeeDetails: z.string().trim().max(300).optional().nullable(),
    isCreditBearing: z.boolean().optional().default(false),
    participationMode: z.enum(['individual', 'team']).optional().default('individual'),
    maxTeamSize: z.coerce.number().int().min(1).max(20).optional().default(1),
    feeBasis: z.enum(['per_person', 'per_team']).optional().default('per_person'),
    isPublicEvent: z.boolean().optional().default(false),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.hasEntryFee && !value.entryFeeAmount) {
      context.addIssue({
        code: 'custom',
        path: ['entryFeeAmount'],
        message: 'Enter the entry fee amount.',
      });
    }
    if (value.hasEntryFee && (!value.entryFeeDetails || value.entryFeeDetails.length < 5)) {
      context.addIssue({
        code: 'custom',
        path: ['entryFeeDetails'],
        message: 'Explain what the entry fee covers.',
      });
    }
    if (value.isCreditBearing && (!value.entryFeeDetails || value.entryFeeDetails.length < 3)) {
      context.addIssue({
        code: 'custom',
        path: ['entryFeeDetails'],
        message: 'Credit-bearing events must disclose their fee position.',
      });
    }
    if (value.participationMode === 'individual' && value.maxTeamSize !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['maxTeamSize'],
        message: 'Individual events have a team size of one.',
      });
    }
    if (value.participationMode === 'team' && value.maxTeamSize < 2) {
      context.addIssue({
        code: 'custom',
        path: ['maxTeamSize'],
        message: 'Team events need space for at least two members.',
      });
    }
    if (value.participationMode === 'individual' && value.feeBasis !== 'per_person') {
      context.addIssue({
        code: 'custom',
        path: ['feeBasis'],
        message: 'Individual events must use a per-person fee.',
      });
    }
  });

const cancelBookingSchema = z
  .object({
    reason: z.string().trim().min(3, 'Give a short cancellation reason.').max(500),
  })
  .strict();

module.exports = { createBookingSchema, cancelBookingSchema };
