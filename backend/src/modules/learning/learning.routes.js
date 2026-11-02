const express=require('express'); const c=require('./learning.controller'); const {authenticate}=require('../../middleware/auth'); const {validateBody}=require('../../middleware/validate'); const s=require('./learning.schemas'); const ah=require('../../lib/asyncHandler');
const router=express.Router(); router.use(authenticate);
router.get('/skills',ah(c.skills)); router.get('/listings',ah(c.listings)); router.get('/listings/mine',ah(c.mine)); router.post('/listings',validateBody(s.listingSchema),ah(c.createListing));
router.post('/listings/:listingId/requests',validateBody(s.requestSchema),ah(c.request)); router.post('/listings/:listingId/sessions',validateBody(s.sessionSchema),ah(c.schedule));
router.post('/listings/:listingId/register',ah(c.register));
router.post('/listings/:listingId/unregister',ah(c.unregister));
router.post('/listings/:listingId/cancel',ah(c.cancelListing));
router.get('/requests/mine',ah(c.myRequests)); router.get('/requests/received',ah(c.received)); router.patch('/requests/:requestId',validateBody(s.decisionSchema),ah(c.decide)); router.post('/requests/:requestId/enrol',ah(c.enrol));
router.get('/sessions',ah(c.sessions)); router.get('/sessions/mine',ah(c.mySessions)); router.post('/sessions/:sessionId/leave',ah(c.leave)); module.exports=router;
