import { Router, Request, Response } from 'express';
import { CmsPage } from '../models/cmsPage';
import { optionalAuth, requireAuth, requireRole, AuthedRequest } from '../middleware/auth';
import { validate, CmsPageSchema } from '../utils/validation';

const router = Router();

function sanitizeCmsHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?(?:iframe|object|embed|form|meta|base|link)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"');
}

router.get('/', async (_req, res: Response) => {
  const pages = await CmsPage.find({ isActive: true }, 'title slug metaTitle metaDescription isActive');
  return res.json(pages);
});

router.get('/admin', requireAuth, requireRole('super_admin'), async (_req, res: Response) => {
  const pages = await CmsPage.find({}, 'title slug metaTitle metaDescription isActive').sort({ title: 1 });
  return res.json(pages);
});

router.get('/:slug', optionalAuth, async (req: AuthedRequest, res: Response) => {
  const isAdmin = req.user?.role === 'super_admin';
  const page = await CmsPage.findOne({ slug: req.params.slug, ...(isAdmin ? {} : { isActive: true }) });
  if (!page) return res.status(404).json({ error: 'Page not found' });
  return res.json(page);
});

router.post('/', requireAuth, requireRole('super_admin'), validate(CmsPageSchema), async (req: Request, res: Response) => {
  try {
    const page = await CmsPage.create({
      ...req.body,
      content: sanitizeCmsHtml(req.body.content),
    });
    return res.status(201).json(page);
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'A page with this slug already exists.' });
    }
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create page' });
  }
});

router.put('/:id', requireAuth, requireRole('super_admin'), validate(CmsPageSchema.partial()), async (req: Request, res: Response) => {
  try {
    const update = {
      ...req.body,
      ...(typeof req.body.content === 'string' ? { content: sanitizeCmsHtml(req.body.content) } : {}),
    };
    const page = await CmsPage.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
    if (!page) return res.status(404).json({ error: 'Not found' });
    return res.json(page);
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'A page with this slug already exists.' });
    }
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update page' });
  }
});

router.delete('/:id', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  await CmsPage.findByIdAndDelete(req.params.id);
  return res.json({ success: true });
});

export default router;
