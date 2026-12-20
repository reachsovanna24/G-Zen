const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken, requireAdmin } = require('../middleware/auth');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/google', authController.googleAuth);
router.get('/google/config', authController.getGoogleConfig);
router.post('/google/connect', authController.googleConnect);
router.post('/admin/login', authController.adminLogin);
router.get('/me', verifyToken, authController.getMe);
router.put('/profile', verifyToken, authController.updateProfile);
router.put('/profile/password', verifyToken, authController.updatePassword);
router.post('/profile/link-google', verifyToken, authController.linkGoogleAccount);

// Admin User Management
router.get('/admin/users', verifyToken, requireAdmin, authController.getAllUsers);
router.post('/admin/users/create', verifyToken, requireAdmin, authController.adminCreateUser);
router.put('/admin/users/:id/role', verifyToken, requireAdmin, authController.updateUserRole);
router.put('/admin/users/:id/password', verifyToken, requireAdmin, authController.adminResetPassword);
router.delete('/admin/users/:id', verifyToken, requireAdmin, authController.deleteUser);

module.exports = router;

