import { Router, Request, Response } from 'express';
import { Brand } from '../models/brand';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate, BrandSchema } from '../utils/validation';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  const brands = await Brand.find({ isActive: true }).sort({ name: 1 });
  return res.json(brands);
});

router.get('/admin', requireAuth, requireRole('super_admin', 'inventory_staff'), async (_req: Request, res: Response) => {
  const brands = await Brand.find().sort({ name: 1 });
  return res.json(brands);
});

router.post('/', requireAuth, requireRole('super_admin', 'inventory_staff'), validate(BrandSchema), async (req: Request, res: Response) => {
  try {
    const brand = await Brand.create(req.body);
    return res.status(201).json(brand);
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'A brand with this slug already exists.' });
    }
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create brand' });
  }
});

router.put('/:id', requireAuth, requireRole('super_admin', 'inventory_staff'), validate(BrandSchema.partial()), async (req: Request, res: Response) => {
  try {
    const brand = await Brand.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!brand) return res.status(404).json({ error: 'Not found' });
    return res.json(brand);
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'A brand with this slug already exists.' });
    }
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update brand' });
  }
});

router.delete('/:id', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  await Brand.findByIdAndDelete(req.params.id);
  return res.json({ success: true });
});

export default router;
