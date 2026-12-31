import { Router, Response } from 'express';
import { User } from '../models/user';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth';
import bcrypt from 'bcryptjs';

const router = Router();

// Only super_admin can manage staff users
router.use(requireAuth);
router.use(requireRole('super_admin'));

// GET all staff members
router.get('/staff', async (_req: AuthedRequest, res: Response) => {
  try {
    const users = await User.find({ role: { $in: ['super_admin', 'order_manager', 'inventory_staff'] } })
      .select('-passwordHash')
      .sort({ createdAt: -1 });
    res.json(users);
  } catch {
    res.status(500).json({ error: 'Failed to fetch staff members' });
  }
});

// POST create new staff member
router.post('/staff', async (req: AuthedRequest, res: Response) => {
  try {
    const { name, email, mobile, role, password } = req.body as {
      name?: string;
      email?: string;
      mobile?: string;
      role?: string;
      password?: string;
    };

    if (!['super_admin', 'order_manager', 'inventory_staff'].includes(role || '')) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }

    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: 'Email already exists' });
    }

    const normalizedMobile = typeof mobile === 'string' && mobile.trim() ? mobile.trim() : undefined;
    if (normalizedMobile) {
      const existingMobile = await User.findOne({ mobile: normalizedMobile });
      if (existingMobile) {
        return res.status(409).json({ error: 'Mobile number is already in use' });
      }
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    const user = new User({
      name: typeof name === 'string' ? name.trim() : undefined,
      email: normalizedEmail,
      ...(normalizedMobile ? { mobile: normalizedMobile } : {}),
      role,
      passwordHash,
      isActive: true,
    });

    await user.save();
    const userObj = user.toObject();
    delete userObj.passwordHash;
    res.status(201).json(userObj);
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'Email or mobile number already exists' });
    }
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// PUT update staff member
router.put('/staff/:id', async (req: AuthedRequest, res: Response) => {
  try {
    const { name, email, mobile, role, isActive, password } = req.body as {
      name?: string;
      email?: string;
      mobile?: string;
      role?: string;
      isActive?: boolean;
      password?: string;
    };

    if (role && !['super_admin', 'order_manager', 'inventory_staff'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : undefined;
    if (normalizedEmail !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Invalid email address' });
    }

    if (password && String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    // prevent demoting yourself
    if (req.user?.sub === req.params.id && role && role !== 'super_admin') {
      return res.status(400).json({ error: 'You cannot demote yourself from super_admin' });
    }
    // prevent deactivating yourself
    if (req.user?.sub === req.params.id && isActive === false) {
      return res.status(400).json({ error: 'You cannot deactivate yourself' });
    }

    const normalizedMobile = typeof mobile === 'string' ? mobile.trim() : undefined;
    const setFields: Record<string, unknown> = {};
    const unsetFields: Record<string, 1> = {};
    if (name !== undefined) setFields.name = name.trim();
    if (normalizedEmail !== undefined) setFields.email = normalizedEmail;
    if (role !== undefined) setFields.role = role;
    if (isActive !== undefined) setFields.isActive = isActive;
    if (normalizedMobile !== undefined) {
      if (normalizedMobile) setFields.mobile = normalizedMobile;
      else unsetFields.mobile = 1;
    }
    if (password) {
      setFields.passwordHash = await bcrypt.hash(String(password), 10);
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: setFields, ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}) },
      { new: true, runValidators: true },
    ).select('-passwordHash');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(user);
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'Email or mobile number already exists' });
    }
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// DELETE remove staff member
router.delete('/staff/:id', async (req: AuthedRequest, res: Response) => {
  try {
    if (req.user?.sub === req.params.id) {
      return res.status(400).json({ error: 'You cannot delete yourself' });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

export default router;
