const router=require('express').Router();
const c=require('../controllers/snippet.controller');
const {requireAuth}=require('../middleware/auth.middleware');
router.use(requireAuth);
router.get('/',c.list);router.post('/',c.create);
router.put('/:id',c.update);router.delete('/:id',c.remove);
router.post('/:id/share',c.share);router.delete('/:id/share',c.revoke);
module.exports=router;
