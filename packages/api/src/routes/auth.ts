import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { OTP } from '../models/otp';
import { User } from '../models/user';
import { Session } from '../models/session';
import { sendOtpEmail } from '../utils/mailer';
import { sendOtpSms, sendWelcomeSms, sendAccountUpdatedSms } from '../utils/sms';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt';
import { validate, LoginSchema, OtpRequestSchema, OtpVerifySchema, ProfileUpdateSchema } from '../utils/validation';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth';

const router = Router();
const OTP_TTL = 10 * 60 * 1000;
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;

const otpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: { error: 'Too many OTP requests. Try again in 15 minutes.' }, standardHeaders: true, legacyHeaders: false });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { error: 'Too many login attempts. Try again in 15 minutes.' }, standardHeaders: true, legacyHeaders: false });

// POST /auth/request-otp
router.post('/request-otp', otpLimiter, validate(OtpRequestSchema), async (req: Request, res: Response) => {
  const { email, mobile } = req.body;
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const hashedOtp = await bcrypt.hash(otp, 10);
  
  let existingUser;

  if (email) {
    const normalizedEmail = email.toLowerCase().trim();
    await OTP.create({ email: normalizedEmail, hashedOtp, expiresAt: new Date(Date.now() + OTP_TTL), used: false });
    await sendOtpEmail(normalizedEmail, otp);
    existingUser = await User.findOne({ email: normalizedEmail });
  } else if (mobile) {
    const normalizedMobile = mobile.trim();
    await OTP.create({ mobile: normalizedMobile, hashedOtp, expiresAt: new Date(Date.now() + OTP_TTL), used: false });
    await sendOtpSms(normalizedMobile, otp);
    existingUser = await User.findOne({ mobile: normalizedMobile });
  }
  
  return res.json({ success: true, isNewUser: !existingUser });
});

// POST /auth/verify-otp
router.post('/verify-otp', otpLimiter, validate(OtpVerifySchema), async (req: Request, res: Response) => {
  try {
    const { email, mobile, otp, name, gender, dateOfBirth } = req.body;
    
    let record;
    let user;

    if (email) {
      const normalizedEmail = email.toLowerCase().trim();
      record = await OTP.findOne({ email: normalizedEmail, used: false, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
      if (!record) return res.status(400).json({ error: 'Your verification code has expired. Request a new code and try again.' });
      const match = await bcrypt.compare(String(otp), record.hashedOtp);
      if (!match) return res.status(400).json({ error: 'That verification code is incorrect. Check it and try again.' });
      user = await User.findOne({ email: normalizedEmail });
      if (!user && (!name?.trim() || !gender)) {
        return res.status(400).json({ error: 'Name and gender are required to create an account.' });
      }
      record.used = true;
      await record.save();
      if (!user) user = await User.create({ email: normalizedEmail, name: name.trim(), gender, ...(dateOfBirth ? { dateOfBirth } : {}) });
    } else if (mobile) {
      const normalizedMobile = mobile.trim();
      record = await OTP.findOne({ mobile: normalizedMobile, used: false, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
      if (!record) return res.status(400).json({ error: 'Your verification code has expired. Request a new code and try again.' });
      const match = await bcrypt.compare(String(otp), record.hashedOtp);
      if (!match) return res.status(400).json({ error: 'That verification code is incorrect. Check it and try again.' });
      user = await User.findOne({ mobile: normalizedMobile });
      if (!user && (!name?.trim() || !gender)) {
        return res.status(400).json({ error: 'Name and gender are required to create an account.' });
      }
      record.used = true;
      await record.save();
      if (!user) {
        user = await User.create({ mobile: normalizedMobile, name: name.trim(), gender, ...(dateOfBirth ? { dateOfBirth } : {}) });
        void sendWelcomeSms(normalizedMobile, 'Clickit').catch(() => {});
      }
    }

    if (!user) return res.status(400).json({ error: "We couldn't create your account. Please try again." });
    const accessToken = signAccessToken({ sub: user._id.toString(), email: user.email, role: user.role });
    const refreshToken = signRefreshToken({ sub: user._id.toString() });
    
    await Session.create({
      user: user._id,
      refreshToken,
      userAgent: req.headers['user-agent'] || 'Unknown Device',
      ip: req.ip || req.connection.remoteAddress || 'Unknown IP',
      expiresAt: new Date(Date.now() + SESSION_TTL)
    });

    return res.json({ accessToken, refreshToken, user: { id: user._id, email: user.email, role: user.role, name: user.name, mobile: user.mobile, gender: user.gender, dateOfBirth: user.dateOfBirth } });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      return res.status(409).json({ error: 'This account identifier is already linked to another account.' });
    }
    console.error('Failed to verify OTP:', error);
    return res.status(500).json({ error: 'We could not verify your account. Please try again.' });
  }
});

// POST /auth/login
router.post('/login', loginLimiter, validate(LoginSchema), async (req: Request, res: Response) => {
  const { email, password, adminOnly } = req.body;
  const normalizedEmail = email.toLowerCase().trim();
  const user = await User.findOne({ email: normalizedEmail, isActive: true });
  if (!user || !user.passwordHash) return res.status(401).json({ error: 'The email or password is incorrect.' });
  const valid = await bcrypt.compare(String(password), user.passwordHash);
  if (!valid) return res.status(401).json({ error: 'The email or password is incorrect.' });
  if (adminOnly && !['super_admin', 'order_manager', 'inventory_staff'].includes(user.role)) {
    return res.status(403).json({ error: 'This account does not have permission to access the admin panel.' });
  }
  const accessToken = signAccessToken({ sub: user._id.toString(), email: user.email, role: user.role });
  const refreshToken = signRefreshToken({ sub: user._id.toString() });

  await Session.create({
    user: user._id,
    refreshToken,
    userAgent: req.headers['user-agent'] || 'Unknown Device',
    ip: req.ip || req.connection.remoteAddress || 'Unknown IP',
    expiresAt: new Date(Date.now() + SESSION_TTL)
  });

  return res.json({ accessToken, refreshToken, user: { id: user._id, email: user.email, role: user.role, name: user.name, mobile: user.mobile, gender: user.gender, dateOfBirth: user.dateOfBirth } });
});

// POST /auth/refresh — exchange refresh token for new access token
router.post('/refresh', async (req: Request, res: Response) => {
  const { refreshToken } = req.body;
  if (!refreshToken) return res.status(400).json({ error: 'Refresh token required' });
  try {
    const payload = verifyRefreshToken(refreshToken) as any;
    const session = await Session.findOne({ refreshToken, user: payload.sub });
    if (!session) return res.status(401).json({ error: 'Session expired or revoked' });

    const user = await User.findById(payload.sub).select('email role isActive');
    if (!user || !user.isActive) return res.status(401).json({ error: 'Your account is unavailable. Please contact support.' });
    
    await Session.updateOne({ _id: session._id }, { $set: { lastActive: new Date() } });

    const accessToken = signAccessToken({ sub: user._id.toString(), email: user.email, role: user.role });
    return res.json({ accessToken });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

// GET /auth/me — get current user from token
router.get('/me', requireAuth, async (req: AuthedRequest, res: Response) => {
  const refreshToken = typeof req.query.refreshToken === 'string' ? req.query.refreshToken : null;
  if (refreshToken) {
    try {
      const payload = verifyRefreshToken(refreshToken) as { sub?: unknown };
      const activeSession = await Session.findOne({
        refreshToken,
        user: req.user!.sub,
        expiresAt: { $gt: new Date() },
      }).select('_id');
      if (
        !activeSession
        || typeof payload.sub !== 'string'
        || payload.sub !== req.user!.sub
      ) {
        return res.status(401).json({ error: 'Session expired or revoked' });
      }
    } catch {
      return res.status(401).json({ error: 'Session expired or revoked' });
    }
  }

  const user = await User.findById(req.user!.sub).select('name email mobile gender dateOfBirth role isActive');
  if (!user || !user.isActive) return res.status(401).json({ error: 'Unauthorized' });
  return res.json({ id: user._id, name: user.name, email: user.email, mobile: user.mobile, gender: user.gender, dateOfBirth: user.dateOfBirth, role: user.role });
});

// PUT /auth/me — update current user profile
router.put('/me', requireAuth, validate(ProfileUpdateSchema), async (req: AuthedRequest, res: Response) => {
  try {
    const { name, mobile, gender, dateOfBirth } = req.body;
    if (mobile) {
      const existingUser = await User.findOne({ mobile, _id: { $ne: req.user!.sub } }).select('_id').lean();
      if (existingUser) return res.status(409).json({ error: 'This mobile number is already linked to another account.' });
    }
    const user = await User.findByIdAndUpdate(req.user!.sub, {
      $set: {
        ...(name !== undefined && { name }),
        ...(mobile !== undefined && { mobile }),
        ...(gender !== undefined && { gender }),
        ...(dateOfBirth !== undefined && { dateOfBirth }),
      }
    }, { new: true, runValidators: true }).select('name email mobile gender dateOfBirth role isActive');
    if (!user || !user.isActive) return res.status(401).json({ error: 'Unauthorized' });
    // SMS account update notification
    const mobileToNotify = mobile || user.mobile;
    if (mobileToNotify) void sendAccountUpdatedSms(mobileToNotify).catch(() => {});
    return res.json({ id: user._id, name: user.name, email: user.email, mobile: user.mobile, gender: user.gender, dateOfBirth: user.dateOfBirth, role: user.role });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      return res.status(409).json({ error: 'This mobile number is already linked to another account.' });
    }
    console.error('Failed to update current user profile:', error);
    return res.status(500).json({ error: "We couldn't update your profile. Please try again." });
  }
});

// GET /auth/sessions — list active sessions for current user
router.get('/sessions', requireAuth, async (req: AuthedRequest, res: Response) => {
  const sessions = await Session.find({ user: req.user!.sub }).sort({ lastActive: -1 }).select('_id userAgent ip lastActive createdAt refreshToken');
  const refreshToken = typeof req.query.refreshToken === 'string' ? req.query.refreshToken : null;
  return res.json(sessions.map(session => ({
    _id: session._id,
    userAgent: session.userAgent,
    ip: session.ip,
    lastActive: session.lastActive,
    createdAt: session.createdAt,
    isCurrent: Boolean(refreshToken && session.refreshToken === refreshToken),
  })));
});

// DELETE /auth/sessions/:id — revoke a specific session
router.delete('/sessions/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (req.params.id === 'current') {
    const refreshToken = typeof req.query.refreshToken === 'string' ? req.query.refreshToken : null;
    if (!refreshToken) return res.status(400).json({ error: 'Current refresh token is required' });
    await Session.findOneAndDelete({ refreshToken, user: req.user!.sub });
    return res.json({ success: true });
  }
  await Session.findOneAndDelete({ _id: req.params.id, user: req.user!.sub });
  return res.json({ success: true });
});

// GET /auth/customers — admin or order manager
router.get('/customers', requireAuth, requireRole('super_admin', 'order_manager'), async (req: AuthedRequest, res: Response) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const skip = (page - 1) * limit;
  const filter: Record<string, unknown> = { role: 'customer' };
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { email: { $regex: escaped, $options: 'i' } },
      { name: { $regex: escaped, $options: 'i' } },
      { mobile: { $regex: escaped, $options: 'i' } },
    ];
  }
  const [items, total] = await Promise.all([
    User.find(filter).select('name email mobile isActive createdAt').sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  return res.json({ items, total });
});

export default router;
