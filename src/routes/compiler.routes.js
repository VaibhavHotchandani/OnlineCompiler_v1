const router=require('express').Router();
const c=require('../controllers/compiler.controller');
const {requireAuth}=require('../middleware/auth.middleware');
const {use}=require('../middleware/rateLimit.middleware');
router.post('/compile',requireAuth,use('compile'),c.compile);
router.get('/languages',c.languages);
module.exports=router;
