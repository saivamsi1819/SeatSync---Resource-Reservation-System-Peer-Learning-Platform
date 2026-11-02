const { z } = require('zod');

const listingSchema = z.object({
  skillId: z.coerce.number().int().positive(),
  title: z.string().trim().min(4).max(160),
  description: z.string().trim().min(20).max(4000),
  format: z.enum(['individual', 'group']),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
  maxParticipants: z.coerce.number().int().min(1).max(4, 'Library learning events are limited to four learners.'),
  startTime: z.string().min(10),
  endTime: z.string().min(10),
}).strict().superRefine((value, ctx) => {
  if (value.format === 'individual' && value.maxParticipants !== 1) {
    ctx.addIssue({ code: 'custom', path: ['maxParticipants'], message: 'Individual listings have one participant.' });
  }
  if (value.format === 'group' && value.maxParticipants < 2) {
    ctx.addIssue({ code: 'custom', path: ['maxParticipants'], message: 'Group listings need at least two participants.' });
  }
});

const requestSchema = z.object({ message: z.string().trim().max(1000).optional().default('') }).strict();
const decisionSchema = z.object({ decision: z.enum(['accepted', 'rejected']) }).strict();
const sessionSchema = z.object({
  startTime: z.string().min(10),
  endTime: z.string().min(10),
  reservationId: z.coerce.number().int().positive().optional().nullable(),
}).strict();

module.exports = { listingSchema, requestSchema, decisionSchema, sessionSchema };
