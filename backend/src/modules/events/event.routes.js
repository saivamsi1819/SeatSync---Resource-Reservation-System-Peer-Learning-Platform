const express = require('express');
const c = require('./event.controller');
const { authenticate } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const { registerSchema } = require('./event.schemas');
const { payEventSchema } = require('../wallet/wallet.schemas');
const ah = require('../../lib/asyncHandler');

const r = express.Router();

r.get('/', ah(c.list));

r.use(authenticate);

r.get('/mine', ah(c.mine));
r.get('/registrations/mine', ah(c.registrations));
r.post('/registrations/:registrationId/unregister', ah(c.unregister));
r.get('/:eventId', ah(c.get));
r.post('/:eventId/register', validateBody(registerSchema), ah(c.register));
r.post('/:eventId/pay', validateBody(payEventSchema), ah(c.pay));

module.exports = r;
