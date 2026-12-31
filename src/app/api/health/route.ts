import { NextRequest, NextResponse } from 'next/server';
import { COLOR_PRESETS } from '@/utils/editor/imageFilterLogic';
import { MAX_PROCESS_DIMENSION, MAX_PROCESS_IMAGE_BYTES } from '@/server/imageProcessService';
import { MAX_GIF_EDGE_PX, MAX_GIF_INPUT_FRAMES } from '@/server/gifService';
import { MAX_GALLERY_TASKS_PER_REQUEST } from '@/server/galleryTasksService';
import { getBackgroundJobQueue } from '@/server/jobQueue';
import { getPlaywrightBrowserPool } from '@/server/playwrightPool';
import { getPythonClassifierWorker } from '@/server/pythonClassifierWorker';
import { getServerWorkloadTelemetry } from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/health
 * Reports service health, version, active AI/imaging capabilities, complete REST endpoint map,
 * supported formats, and limits for headless API consumers.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  return NextResponse.json({
    status: 'ok',
    app: 'FrameVault / Ultimate Image Processor',
    version: '1.1.0',
    timestamp: new Date().toISOString(),
    endpoints: {
      system: {
        health: `${origin}/api/health`,
        openapi: `${origin}/api/openapi.json`,
        presets: `${origin}/api/presets`,
        jobs: `${origin}/api/jobs`,
        diagnosticsLogs: `${origin}/api/diagnostics/logs`,
        diagnosticsCrashes: `${origin}/api/diagnostics/crashes`,
        diagnosticsExport: `${origin}/api/diagnostics/export`,
        exportProject: `${origin}/api/export-full-project`,
      },
      captureAndTasks: {
        scrape: `${origin}/api/scrape`,
        discoverGalleries: `${origin}/api/scrape/discover-galleries`,
        nestedScrape: `${origin}/api/scrape/nested`,
        galleryTasks: `${origin}/api/tasks/gallery`,
        instagramProfile: `${origin}/api/instagram/profile`,
        deepResolve: `${origin}/api/deep-resolve`,
      },
      delivery: {
        links: `${origin}/api/links`,
        downloadFile: `${origin}/api/download-file`,
        downloadLink: `${origin}/api/download-link`,
        downloadZip: `${origin}/api/download-zip`,
        proxy: `${origin}/api/proxy`,
      },
      processingAndEditing: {
        process: `${origin}/api/process`,
        processBatch: `${origin}/api/process/batch`,
        inspect: `${origin}/api/inspect`,
        convert: `${origin}/api/convert`,
        gif: `${origin}/api/gif`,
        cropResizeScanDir: `${origin}/api/crop-resize/scan-dir`,
        cropResizeLocalPreview: `${origin}/api/crop-resize/local-preview`,
        cropResizeProcessDir: `${origin}/api/crop-resize/process-dir`,
        cropResizeDownloadZip: `${origin}/api/crop-resize/download-zip`,
      },
      smbGallery: {
        discover: `${origin}/api/smb/discover`,
        shares: `${origin}/api/smb/shares`,
        browse: `${origin}/api/smb/browse`,
        file: `${origin}/api/smb/file`,
      },
      aiAndWorkflows: {
        humanFaceFilter: `${origin}/api/ai/human-face-filter`,
        classifyHumansStatus: `${origin}/api/ai/classify-humans/status`,
        classifyHumansSetup: `${origin}/api/ai/classify-humans/setup`,
        classifyHumansAnalyzeBatch: `${origin}/api/ai/classify-humans/analyze-batch`,
        classifyHumansCluster: `${origin}/api/ai/classify-humans/cluster`,
        classifyHumansDiskClassify: `${origin}/api/ai/classify-humans/disk-classify`,
        classifyHumansDownloadZip: `${origin}/api/ai/classify-humans/download-zip`,
        classifyHumansExportDisk: `${origin}/api/ai/classify-humans/export-disk`,
        gemmaStatus: `${origin}/api/ai/gemma/status`,
        gemmaCaption: `${origin}/api/ai/gemma/caption`,
        gemmaChat: `${origin}/api/ai/gemma/chat`,
        gemmaDiskCaption: `${origin}/api/ai/gemma/disk-caption`,
        gemmaExportZip: `${origin}/api/ai/gemma/export-zip`,
        geminiVision: `${origin}/api/ai/gemini/vision`,
        geminiImageGen: `${origin}/api/ai/gemini/image-gen`,
        customLlm: `${origin}/api/ai/custom-llm`,
        localImageGen: `${origin}/api/ai/local-image-gen`,
        aiWorkflow: `${origin}/api/ai/workflow`,
        promptEnhance: `${origin}/api/ai/prompt-enhance`,
      },
    },
    capabilities: {
      sharpNative: true,
      sharpBoundedConcurrency: true,
      playwrightPool: true,
      streamingZipArchives: true,
      workerThreadGifEncoder: true,
      persistentPythonWorker: true,
      backgroundJobQueue: true,
      animatedGifEncoder: true,
      archiveZip: true,
      smbClient: true,
      crashReporting: true,
      structuredLogging: true,
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      gemmaServerUrlConfigured: Boolean((process.env.GEMMA_SERVER_URL || '').trim()),
    },
    workload: getServerWorkloadTelemetry(),
    workers: {
      playwrightPool: getPlaywrightBrowserPool().getStats(),
      pythonWorker: getPythonClassifierWorker().getStats(),
      backgroundJobs: getBackgroundJobQueue().getStats(),
    },
    limits: {
      maxProcessImageBytes: MAX_PROCESS_IMAGE_BYTES,
      maxProcessDimension: MAX_PROCESS_DIMENSION,
      maxProcessBatchItems: 20,
      maxGifInputFrames: MAX_GIF_INPUT_FRAMES,
      maxGifEdgePx: MAX_GIF_EDGE_PX,
      maxGalleryTasksPerRequest: MAX_GALLERY_TASKS_PER_REQUEST,
      maxFaceFilterBatch: 12,
    },
    supportedOutputFormats: ['jpeg', 'png', 'webp', 'avif', 'tiff', 'ico', 'bmp', 'gif'],
    presets: COLOR_PRESETS.map((p) => ({ id: p.id, label: p.label, tagline: p.tagline })),
  });
}
