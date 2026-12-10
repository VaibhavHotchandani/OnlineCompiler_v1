const router=require('express').Router();
const c=require('../controllers/submission.controller');
const {requireAuth}=require('../middleware/auth.middleware');
const {use}=require('../middleware/rateLimit.middleware');
router.use(requireAuth,use('poll'));
router.get('/',c.list);router.get('/:id',c.get);
module.exports=router;
