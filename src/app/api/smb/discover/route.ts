import { NextRequest, NextResponse } from 'next/server';
import {
  detectLocalLanInterfaces,
  discoverLanSmbDevices,
  formatFriendlySmbError,
  getLanDiscoveryContext,
} from '@/server/smbService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const interfaces = detectLocalLanInterfaces();
  return NextResponse.json({
    interfaces,
    runtimeContext: getLanDiscoveryContext(interfaces),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      subnetCidr?: string;
      subnets?: string[];
      targetHost?: string;
      port?: number;
      includePort139?: boolean;
      includeCommonWifiSubnets?: boolean;
    };

    const result = await discoverLanSmbDevices({
      subnetCidr: typeof body.subnetCidr === 'string' ? body.subnetCidr : undefined,
      subnets: Array.isArray(body.subnets)
        ? body.subnets.filter((s): s is string => typeof s === 'string')
        : undefined,
      targetHost: typeof body.targetHost === 'string' ? body.targetHost : undefined,
      port: typeof body.port === 'number' ? body.port : undefined,
      includePort139: Boolean(body.includePort139),
      includeCommonWifiSubnets: Boolean(body.includeCommonWifiSubnets),
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatFriendlySmbError(err) },
      { status: 400 }
    );
  }
}
