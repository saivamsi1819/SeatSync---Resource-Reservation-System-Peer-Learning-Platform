const { z } = require('zod');
const registerSchema = z.object({}).strict();
module.exports = { registerSchema };
