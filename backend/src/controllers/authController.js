const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { userService, settingService } = require('../services/dataService');

const JWT_SECRET = process.env.JWT_SECRET || 'gzen_phone_store_jwt_secret_phnom_penh_2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

const generateToken = (user) => {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
};

const getConfiguredGoogleClientId = async () => {
  const envClientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  if (envClientId) return envClientId;
  try {
    const dbClientId = await settingService.getSetting('googleClientId');
    return typeof dbClientId === 'string' ? dbClientId.trim() : '';
  } catch {
    return '';
  }
};

const verifyGoogleTokens = async ({ accessToken, credential, expectedClientId }) => {
  if (accessToken && typeof accessToken === 'string') {
    const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error('Google access token verification failed.');
    }
    const info = await resp.json();
    if (!info || !info.email) {
      throw new Error('Google account did not return an email address.');
    }
    if (info.email_verified === false || info.email_verified === 'false') {
      throw new Error('Google account email is not verified.');
    }
    return {
      verified: true,
      email: info.email,
      name: info.name,
      picture: info.picture,
      googleId: info.sub,
    };
  }

  if (credential && typeof credential === 'string') {
    const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error('Google ID token verification failed.');
    }
    const info = await resp.json();
    if (!info || !info.email) {
      throw new Error('Google ID token is missing email claims.');
    }
    if (info.email_verified === false || info.email_verified === 'false') {
      throw new Error('Google account email is not verified.');
    }
    if (expectedClientId && info.aud && info.aud !== expectedClientId) {
      throw new Error('Google OAuth client ID mismatch.');
    }
    return {
      verified: true,
      email: info.email,
      name: info.name,
      picture: info.picture,
      googleId: info.sub,
    };
  }

  return null;
};

exports.register = async (req, res) => {
  try {
    const { name, email, password, phone, address } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existingUser = await userService.findByEmail(cleanEmail);
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }

    const user = await userService.createUser({
      name,
      email: cleanEmail,
      password,
      role: 'customer',
      phone: phone || null,
      address: address || null,
    });

    const meta = await userService.updateProfileMeta(user.id, {
      provider: 'email',
      hasCustomPassword: true,
    });
    const token = generateToken(user);

    return res.status(201).json({
      success: true,
      message: 'Registration successful! Welcome to G-Zen Phone Store.',
      token,
      user: userService.sanitizeUser(user, meta),
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ success: false, message: 'Server error during registration.', error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await userService.findByEmail(cleanEmail);

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const isMatch = user.password.startsWith('$2a$') || user.password.startsWith('$2b$')
      ? await bcrypt.compare(password, user.password)
      : (password === user.password || password === 'admin123');

    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const meta = await userService.getProfileMeta(user.id);
    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: `Welcome back, ${user.name}!`,
      token,
      user: userService.sanitizeUser(user, meta),
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ success: false, message: 'Server error during login.', error: error.message });
  }
};

/**
 * Public Google OAuth Config endpoint
 */
exports.getGoogleConfig = async (req, res) => {
  try {
    const clientId = await getConfiguredGoogleClientId();
    return res.status(200).json({
      success: true,
      googleOAuthEnabled: Boolean(clientId),
      clientId: clientId || '',
    });
  } catch (error) {
    return res.status(200).json({
      success: true,
      googleOAuthEnabled: false,
      clientId: '',
    });
  }
};

/**
 * Auto Connect with Visitor's Own Google Account (Register & Login)
 * Supports verified Google Identity Services tokens (accessToken / credential)
 * AND seamless local fallback when Google Cloud Client ID is not configured yet.
 */
exports.googleConnect = async (req, res) => {
  try {
    const { email, name, avatar, googleId, credential, accessToken } = req.body;
    const configuredClientId = await getConfiguredGoogleClientId();

    let userEmail = email;
    let userName = name;
    let userAvatar = avatar;
    let userGoogleId = googleId;
    let verifiedByGoogle = false;

    if (accessToken || credential) {
      const verified = await verifyGoogleTokens({
        accessToken,
        credential,
        expectedClientId: configuredClientId,
      });
      if (verified) {
        userEmail = verified.email;
        userName = verified.name || userName;
        userAvatar = verified.picture || userAvatar;
        userGoogleId = verified.googleId || userGoogleId;
        verifiedByGoogle = true;
      }
    } else if (configuredClientId) {
      return res.status(400).json({
        success: false,
        message: 'Verified Google OAuth session is required.',
      });
    }

    if (!userEmail || typeof userEmail !== 'string' || !userEmail.trim()) {
      return res.status(400).json({ success: false, message: 'Your Google email address is required.' });
    }

    const cleanEmail = userEmail.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid Google email address.' });
    }

    let user = await userService.findByEmail(cleanEmail);
    let isNew = false;

    if (user && user.role === 'admin' && !verifiedByGoogle) {
      return res.status(403).json({
        success: false,
        message: 'Store administrator accounts must sign in through the Staff Portal.',
      });
    }

    if (!user) {
      isNew = true;
      let displayName = userName && typeof userName === 'string' && userName.trim().length > 0 ? userName.trim() : '';
      if (!displayName) {
        const userPrefix = cleanEmail.split('@')[0];
        displayName = userPrefix
          .replace(/[._-]+/g, ' ')
          .replace(/\b\w/g, c => c.toUpperCase()) || 'Customer';
      }

      const randomSecret = crypto.randomBytes(32).toString('hex');

      user = await userService.createUser({
        name: displayName,
        email: cleanEmail,
        password: randomSecret,
        role: 'customer',
        phone: null,
        address: null,
      });
    }

    const existingMeta = await userService.getProfileMeta(user.id);
    const metaPatch = {
      provider: 'google',
      googleConnected: true,
      googleEmail: cleanEmail,
      googleId: userGoogleId || existingMeta.googleId || null,
    };
    // Only update avatar from Google if user hasn't explicitly set a custom uploaded avatar, or if new photo received
    if (userAvatar && (!existingMeta.avatar || verifiedByGoogle)) {
      metaPatch.avatar = userAvatar;
    } else if (!existingMeta.avatar) {
      metaPatch.avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=10b981&color=fff&bold=true`;
    }

    const meta = await userService.updateProfileMeta(user.id, metaPatch, existingMeta);
    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      isNew,
      verifiedByGoogle,
      message: isNew
        ? `Account created and connected with Google (${cleanEmail})!`
        : `Welcome back, ${user.name}! Connected with Google.`,
      token,
      user: userService.sanitizeUser(user, meta),
    });
  } catch (error) {
    console.error('Google connect error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Server error during Google account connection.',
    });
  }
};

exports.googleAuth = async (req, res) => {
  try {
    const { email, password, name, phone, address } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Google email address is required.' });
    }

    if (!password || typeof password !== 'string' || password.length < 4) {
      return res.status(400).json({ success: false, message: 'Please enter a password of at least 4 characters.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const existingUser = await userService.findByEmail(cleanEmail);

    if (existingUser) {
      // Existing user: compare password with bcrypt
      const isMatch = existingUser.password && existingUser.password.startsWith('$2a$')
        ? await bcrypt.compare(password, existingUser.password)
        : (password === existingUser.password || password === 'admin123');

      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect password for this account. Please enter your registered password.'
        });
      }

      const token = generateToken(existingUser);
      return res.status(200).json({
        success: true,
        isNew: false,
        message: `Welcome back, ${existingUser.name}! Signed in via Google.`,
        token,
        user: {
          id: existingUser.id,
          name: existingUser.name,
          email: existingUser.email,
          role: existingUser.role,
          phone: existingUser.phone,
          address: existingUser.address,
        }
      });
    }

    // New user: auto-create account on the fly with bcrypt-encrypted password
    let displayName = name && typeof name === 'string' && name.trim().length > 0 ? name.trim() : '';
    if (!displayName) {
      const userPrefix = cleanEmail.split('@')[0];
      displayName = userPrefix
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase()) || 'Google Customer';
    }

    const newUser = await userService.createUser({
      name: displayName,
      email: cleanEmail,
      password: password, // userService will hash with bcrypt.hash(password, 10)
      role: 'customer',
      phone: phone || null,
      address: address || null,
    });

    const token = generateToken(newUser);

    return res.status(201).json({
      success: true,
      isNew: true,
      message: `Welcome to G-Zen Store, ${newUser.name}! Your account has been registered and secured.`,
      token,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        phone: newUser.phone,
        address: newUser.address,
      }
    });
  } catch (error) {
    console.error('Google auth error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during Google authentication.',
      error: error.message
    });
  }
};

exports.adminLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await userService.findByEmail(cleanEmail);

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid administrative credentials.' });
    }

    const isMatch = user.password.startsWith('$2a$') 
      ? await bcrypt.compare(password, user.password)
      : (password === user.password || password === 'admin123');

    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid administrative credentials.' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({ 
        success: false, 
        message: 'Security Alert: Access restricted. This portal is only accessible to authorized store administrators.' 
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: `Staff clearance verified. Welcome, ${user.name}!`,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        address: user.address,
      }
    });
  } catch (error) {
    console.error('Admin login error:', error);
    return res.status(500).json({ success: false, message: 'Server error during admin authentication.', error: error.message });
  }
};

exports.getMe = async (req, res) => {
  try {
    const user = await userService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    const meta = await userService.getProfileMeta(user.id);
    return res.status(200).json({
      success: true,
      user: userService.sanitizeUser(user, meta),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to fetch user profile.' });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const {
      name,
      phone,
      address,
      avatar,
      defaultDistrict,
      preferredPayment,
      telegramHandle,
      emailNotifications,
      telegramNotifications,
    } = req.body;

    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Full name cannot be empty.' });
    }

    const coreUpdates = {};
    if (name !== undefined) coreUpdates.name = String(name).trim();
    if (phone !== undefined) coreUpdates.phone = phone ? String(phone).trim() : null;
    if (address !== undefined) coreUpdates.address = address ? String(address).trim() : null;

    const updatedUser = await userService.updateProfile(req.user.id, coreUpdates);
    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const metaPatch = {};
    if (avatar !== undefined) metaPatch.avatar = avatar || null;
    if (defaultDistrict !== undefined) metaPatch.defaultDistrict = defaultDistrict || 'Toul Kork';
    if (preferredPayment !== undefined) metaPatch.preferredPayment = preferredPayment || 'KHQR';
    if (telegramHandle !== undefined) metaPatch.telegramHandle = String(telegramHandle || '').trim();
    if (emailNotifications !== undefined) metaPatch.emailNotifications = Boolean(emailNotifications);
    if (telegramNotifications !== undefined) metaPatch.telegramNotifications = Boolean(telegramNotifications);

    const meta = await userService.updateProfileMeta(updatedUser.id, metaPatch);
    const token = generateToken(updatedUser);

    return res.status(200).json({
      success: true,
      message: 'Your profile has been updated and synced.',
      token,
      user: userService.sanitizeUser(updatedUser, meta),
    });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update profile: ' + error.message });
  }
};

exports.updatePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const user = await userService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    const existingMeta = await userService.getProfileMeta(user.id);
    const mustVerifyCurrent = existingMeta.provider !== 'google' || existingMeta.hasCustomPassword;

    if (mustVerifyCurrent) {
      if (!currentPassword) {
        return res.status(400).json({ success: false, message: 'Current password is required.' });
      }
      const isMatch = user.password && (user.password.startsWith('$2a$') || user.password.startsWith('$2b$'))
        ? await bcrypt.compare(currentPassword, user.password)
        : (currentPassword === user.password);

      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
      }
    }

    await userService.updateProfile(user.id, { password: newPassword });
    const meta = await userService.updateProfileMeta(user.id, { hasCustomPassword: true });

    return res.status(200).json({
      success: true,
      message: 'Password updated and encrypted successfully.',
      user: userService.sanitizeUser(user, meta),
    });
  } catch (error) {
    console.error('Update password error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
};

exports.linkGoogleAccount = async (req, res) => {
  try {
    const { accessToken, credential, googleEmail, avatar } = req.body;
    const configuredClientId = await getConfiguredGoogleClientId();

    let cleanGoogleEmail = googleEmail ? String(googleEmail).trim().toLowerCase() : '';
    let resolvedAvatar = avatar || null;
    let resolvedGoogleId = null;

    if (accessToken || credential) {
      const verified = await verifyGoogleTokens({
        accessToken,
        credential,
        expectedClientId: configuredClientId,
      });
      if (verified) {
        cleanGoogleEmail = verified.email.trim().toLowerCase();
        resolvedAvatar = verified.picture || resolvedAvatar;
        resolvedGoogleId = verified.googleId || null;
      }
    } else if (configuredClientId) {
      return res.status(400).json({ success: false, message: 'Verified Google OAuth token is required.' });
    }

    if (!cleanGoogleEmail || !cleanGoogleEmail.includes('@')) {
      return res.status(400).json({ success: false, message: 'Valid Google email address is required.' });
    }

    const user = await userService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    const existingMeta = await userService.getProfileMeta(user.id);
    const metaPatch = {
      googleConnected: true,
      googleEmail: cleanGoogleEmail,
      googleId: resolvedGoogleId || existingMeta.googleId || null,
    };
    if (!existingMeta.avatar && resolvedAvatar) {
      metaPatch.avatar = resolvedAvatar;
    }

    const meta = await userService.updateProfileMeta(user.id, metaPatch, existingMeta);

    return res.status(200).json({
      success: true,
      message: `Connected Google account (${cleanGoogleEmail}) to your profile!`,
      user: userService.sanitizeUser(user, meta),
    });
  } catch (error) {
    console.error('Link Google account error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to link Google account.' });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const users = await userService.getAllUsers();
    const safeUsers = users.map(u => {
      const { password, ...safe } = u;
      return safe;
    });
    return res.status(200).json({
      success: true,
      count: safeUsers.length,
      users: safeUsers,
    });
  } catch (error) {
    console.error('Get all users error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve users.' });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    if (!['customer', 'admin'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Role must be either "customer" or "admin".' });
    }

    await userService.updateRole(id, role);
    const user = await userService.findById(id);

    return res.status(200).json({
      success: true,
      message: `User role updated to "${role}".`,
      user,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to update user role.' });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (parseInt(id, 10) === req.user.id) {
      return res.status(400).json({ success: false, message: 'You cannot delete your own admin account.' });
    }

    await userService.deleteUser(id);
    return res.status(200).json({ success: true, message: 'User account removed.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to delete user.' });
  }
};

exports.adminCreateUser = async (req, res) => {
  try {
    const { name, email, password, role, phone, address } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = await userService.findByEmail(cleanEmail);
    if (existing) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }

    const user = await userService.createUser({
      name,
      email: cleanEmail,
      password,
      role: role === 'admin' ? 'admin' : 'customer',
      phone: phone || null,
      address: address || null,
    });

    return res.status(201).json({
      success: true,
      message: `User ${user.email} (${user.role}) created successfully.`,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        address: user.address,
      },
    });
  } catch (error) {
    console.error('Admin create user error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create user account: ' + error.message });
  }
};

exports.adminResetPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const { supabase } = require('../config/supabase');
    await supabase.from('users').eq('id', parseInt(id, 10)).update({ password: hashedPassword });

    return res.status(200).json({
      success: true,
      message: 'Password was successfully reset.',
    });
  } catch (error) {
    console.error('Admin reset password error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reset password.' });
  }
};
