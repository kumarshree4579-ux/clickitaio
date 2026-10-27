import { Router, Response } from 'express';
import { Media } from '../models/media';
import { Product } from '../models/product';
import { deleteFromCloudinary } from '../utils/cloudinary';
import { requireAuth, requireAdmin, AuthedRequest } from '../middleware/auth';

const router = Router();

async function buildUrlCountMap(mediaUrls: string[]): Promise<Record<string, number>> {
  const linkedProducts = await Product.find(
    { 'images.url': { $in: mediaUrls } },
    { 'images.url': 1 }
  ).lean();
  const map: Record<string, number> = {};
  for (const p of linkedProducts) {
    for (const img of p.images) {
      map[img.url] = (map[img.url] || 0) + 1;
    }
  }
  return map;
}

function applyLinkFilter<T extends { url: string; linkCount: number }>(items: T[], filter: string): T[] {
  if (filter === 'unlinked') return items.filter(m => m.linkCount === 0);
  if (filter === 'linked') return items.filter(m => m.linkCount > 0);
  if (filter === 'multi') return items.filter(m => m.linkCount > 1);
  return items;
}

// ─── GET /media — paginated list with filters ───
router.get('/', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const { page = '1', limit = '40', filter = 'all', q = '' } = req.query as any;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const lim = parseInt(limit);

    const query: any = {};
    if (q) query.originalName = { $regex: q, $options: 'i' };

    const [items, total] = await Promise.all([
      Media.find(query).sort({ createdAt: -1 }).skip(skip).limit(lim).lean(),
      Media.countDocuments(query),
    ]);

    const urlCountMap = await buildUrlCountMap(items.map(m => m.url));
    const enriched = items.map(m => ({ ...m, linkCount: urlCountMap[m.url] || 0 }));
    const filtered = filter === 'all' ? enriched : applyLinkFilter(enriched, filter);

    return res.json({
      items: filtered,
      total: filter === 'all' ? total : filtered.length,
      page: parseInt(page),
      limit: lim,
    });
  } catch (err) {
    console.error('media list error', err);
    return res.status(500).json({ error: 'Failed to fetch media' });
  }
});

// ─── GET /media/ids — get all IDs matching filter ───
router.get('/ids', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const { filter = 'all', q = '' } = req.query as any;

    const query: any = {};
    if (q) query.originalName = { $regex: q, $options: 'i' };

    const items = await Media.find(query).select('_id url').lean();

    if (filter === 'all') return res.json({ ids: items.map(m => m._id) });

    const urlCountMap = await buildUrlCountMap(items.map(m => m.url));
    const enriched = items.map(m => ({ ...m, linkCount: urlCountMap[m.url] || 0 }));
    const filtered = applyLinkFilter(enriched, filter);

    return res.json({ ids: filtered.map(m => m._id) });
  } catch (err) {
    console.error('media ids error', err);
    return res.status(500).json({ error: 'Failed to fetch media ids' });
  }
});

// ─── GET /media/:id/products — products linked to this image ───
router.get('/:id/products', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const media = await Media.findById(req.params.id);
    if (!media) return res.status(404).json({ error: 'Media not found' });

    const products = await Product.find(
      { 'images.url': media.url },
      { name: 1, sku: 1, slug: 1, images: 1 }
    ).lean();

    return res.json(products);
  } catch {
    return res.status(500).json({ error: 'Failed to fetch linked products' });
  }
});

// ─── DELETE /media/:id — single delete from Cloudinary + DB ───
router.delete('/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const media = await Media.findById(req.params.id);
    if (!media) return res.status(404).json({ error: 'Media not found' });

    try { await deleteFromCloudinary(media.public_id); } catch {}
    await Media.findByIdAndDelete(media._id);

    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: 'Delete failed' });
  }
});

export default router;
