const {z}=require('zod');
const loanSchema=z.object({equipmentId:z.coerce.number().int().positive(),quantity:z.coerce.number().int().min(1).max(50),purpose:z.string().trim().min(5).max(1000),dueAt:z.string().min(10)}).strict();
module.exports={loanSchema};
