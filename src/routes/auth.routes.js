const router=require('express').Router();
const c=require('../controllers/auth.controller');
const {requireAuth}=require('../middleware/auth.middleware');
const {use}=require('../middleware/rateLimit.middleware');
router.post('/register',use('auth'),c.register);
router.post('/login',use('auth'),c.login);
router.post('/logout',c.logout);
router.get('/me',requireAuth,c.me);
module.exports=router;
