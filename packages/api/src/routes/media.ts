import { Router, Response } from 'express';
import { Media } from '../models/media';
import { Product } from '../models/product';
import { deleteFromCloudinary } from '../utils/cloudinary';
import { requireAuth, requireAdmin, requireRole, AuthedRequest } from '../middleware/auth';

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
router.get('/', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const lim = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '40'), 10) || 40));
    const filter = String(req.query.filter || 'all');
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const skip = (page - 1) * lim;

    const matchStage: Record<string, unknown> = {};
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      matchStage.originalName = { $regex: escaped, $options: 'i' };
    }

    if (filter === 'all') {
      const [items, total] = await Promise.all([
        Media.find(matchStage).sort({ createdAt: -1 }).skip(skip).limit(lim).lean(),
        Media.countDocuments(matchStage),
      ]);
      const urlCountMap = await buildUrlCountMap(items.map(m => m.url));
      const enriched = items.map(m => ({ ...m, linkCount: urlCountMap[m.url] || 0 }));
      return res.json({ items: enriched, total, page, limit: lim });
    }

    const linkFilterMatch =
      filter === 'unlinked'
        ? { linkCount: 0 }
        : filter === 'linked'
          ? { linkCount: { $gt: 0 } }
          : filter === 'multi'
            ? { linkCount: { $gt: 1 } }
            : {};

    const [aggregated] = await Media.aggregate([
      ...(Object.keys(matchStage).length ? [{ $match: matchStage }] : []),
      { $sort: { createdAt: -1 as const } },
      {
        $lookup: {
          from: 'products',
          localField: 'url',
          foreignField: 'images.url',
          as: 'linkedProducts',
        },
      },
      { $addFields: { linkCount: { $size: '$linkedProducts' } } },
      { $project: { linkedProducts: 0 } },
      ...(Object.keys(linkFilterMatch).length ? [{ $match: linkFilterMatch }] : []),
      {
        $facet: {
          items: [{ $skip: skip }, { $limit: lim }],
          meta: [{ $count: 'total' }],
        },
      },
    ]);

    const items = aggregated?.items || [];
    const total = aggregated?.meta?.[0]?.total || 0;
    return res.json({ items, total, page, limit: lim });
  } catch (err) {
    console.error('media list error', err);
    return res.status(500).json({ error: 'Failed to fetch media' });
  }
});

// ─── GET /media/ids — get all IDs matching filter ───
router.get('/ids', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
  try {
    const { filter = 'all', q = '' } = req.query as { filter?: string; q?: string };

    const query: Record<string, unknown> = {};
    if (q) {
      const escaped = String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.originalName = { $regex: escaped, $options: 'i' };
    }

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
router.get('/:id/products', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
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
