import { NextRequest, NextResponse } from 'next/server';
import { buildPresetsCatalog } from '@/server/presetsCatalogService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/presets?category=aspect|color|themes|ai-styles|ai-models|workflows|export|formats
 * Returns all FrameVault presets, aspect ratios, themes, styles, models, and export templates.
 */
export async function GET(req: NextRequest) {
  const category = req.nextUrl.searchParams.get('category');
  const payload = buildPresetsCatalog(category);

  if (category && !('category' in payload)) {
    return NextResponse.json(
      {
        error: `Unknown preset category "${category}".`,
        availableCategories: payload.categories,
      },
      { status: 400 }
    );
  }

  return NextResponse.json(payload);
}
