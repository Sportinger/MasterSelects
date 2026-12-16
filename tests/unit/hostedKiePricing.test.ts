import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  calculateHostedImageCost,
  calculateHostedKlingCost,
  calculateHostedSeedanceCost,
  calculateHostedSunoCost,
  createHostedImageTask,
  createHostedKlingTask,
  createHostedSeedanceTask,
  createHostedSunoSoundsTask,
  getHostedKlingTask,
  RUNWAY_RETIRED_MESSAGE,
} from '../../functions/lib/kieai';
import { normalizeHostedImageParams, normalizeHostedKlingParams } from '../../functions/lib/providers/kieai';
import type { Env } from '../../functions/lib/env';
import { getModelCreditCost } from '../../functions/lib/modelPricing';
import { getFlashBoardPriceEstimate } from '../../src/services/flashboard/FlashBoardPricing';

describe('hosted Kie.ai pricing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('charges hosted Kling 3.0 at the 6x MasterSelects cloud multiplier (Kie prices 2026-12-11)', () => {
    // Kie: std 15.1/22.7, pro 20.2/30.2, 4K 75.5 credits per second.
    expect(calculateHostedKlingCost('std', 10, false)).toBe(906);
    expect(calculateHostedKlingCost('std', 10, true)).toBe(1362);
    expect(calculateHostedKlingCost('pro', 10, false)).toBe(1212);
    expect(calculateHostedKlingCost('pro', 10, true)).toBe(1812);
    expect(calculateHostedKlingCost('4K', 10, false)).toBe(4530);
    expect(calculateHostedKlingCost('std', 3, false)).toBe(272);
  });

  it('charges hosted Nano Banana 2 image generation at the 6x cloud multiplier', () => {
    expect(calculateHostedImageCost('nano-banana-2', '1K')).toBe(48);
    expect(calculateHostedImageCost('nano-banana-2', '2K')).toBe(72);
    expect(calculateHostedImageCost('nano-banana-2', '4K')).toBe(108);
  });

  it('rejects currently failing hosted Imagen providers at the route boundary', () => {
    expect(normalizeHostedImageParams({
      aspectRatio: '16:9',
      outputType: 'image',
      prompt: 'tree',
      provider: 'google/imagen4-fast',
      resolution: '1K',
    })).toBeNull();
  });

  it('uses hosted image edit provider input keys', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          downloadUrl: 'https://cdn.example.com/download/source',
          fileUrl: 'https://cdn.example.com/source.png',
        },
        success: true,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: { taskId: 'gpt_image_edit_task_1' },
        msg: 'success',
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedImageTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: 'auto',
      imageInputs: ['data:image/png;base64,AAAA'],
      prompt: 'Keep the subject and replace the background.',
      provider: 'gpt-image-2-image-to-image',
      resolution: '1K',
    })).resolves.toEqual({ taskId: 'gpt_image_edit_task_1' });

    const createBody = JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string);
    expect(createBody.input).toEqual({
      aspect_ratio: 'auto',
      input_urls: ['https://cdn.example.com/source.png'],
      prompt: 'Keep the subject and replace the background.',
      resolution: '1K',
    });
  });

  it('uploads parallel Nano Banana references with distinct names and detected PNG media types', async () => {
    const uploadedFiles: Array<{ fileName: string; mimeType: string }> = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.body instanceof FormData) {
        const fileName = String(init.body.get('fileName'));
        const file = init.body.get('file');

        if (!(file instanceof Blob)) {
          throw new Error('Expected an uploaded image blob');
        }

        uploadedFiles.push({ fileName, mimeType: file.type });
        return new Response(JSON.stringify({
          data: {
            fileUrl: `https://cdn.example.com/${fileName}`,
          },
          success: true,
        }), { status: 200 });
      }

      return new Response(JSON.stringify({
        code: 200,
        data: { taskId: 'nano_banana_task_1' },
        msg: 'success',
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedImageTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '16:9',
      imageInputs: [
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
        'data:application/octet-stream;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAAC',
      ],
      prompt: 'Place the complete logo from REF 2 onto the image from REF 1.',
      provider: 'nano-banana-2',
      resolution: '1K',
    })).resolves.toEqual({ taskId: 'nano_banana_task_1' });

    expect(uploadedFiles).toHaveLength(2);
    expect(new Set(uploadedFiles.map(({ fileName }) => fileName)).size).toBe(2);
    expect(uploadedFiles.every(({ fileName }) => fileName.endsWith('.png'))).toBe(true);
    expect(uploadedFiles.every(({ mimeType }) => mimeType === 'image/png')).toBe(true);

    const createBody = JSON.parse(fetchMock.mock.calls[2]?.[1]?.body as string);
    expect(createBody.input.image_input).toEqual(uploadedFiles.map(
      ({ fileName }) => `https://cdn.example.com/${fileName}`,
    ));
  });

  it('normalizes hosted Kling reference media for production cloud requests', () => {
    expect(normalizeHostedKlingParams({
      duration: 5,
      mode: '4K',
      prompt: 'Make REF 1 walk through the frame.',
      provider: 'cloud-kling',
      referenceMedia: [
        {
          fileName: 'hero.png',
          label: 'Hero',
          mediaType: 'image',
          mimeType: 'image/png',
          source: 'data:image/png;base64,AAAA',
        },
      ],
    })).toMatchObject({
      mode: '4K',
      provider: 'kling-3.0',
      referenceMedia: [
        {
          fileName: 'hero.png',
          label: 'Hero',
          mediaType: 'image',
          mimeType: 'image/png',
          source: 'data:image/png;base64,AAAA',
        },
      ],
    });
  });

  it('uploads hosted Kling reference media into Kie.ai kling_elements', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          downloadUrl: 'https://cdn.example.com/download/hero',
          fileUrl: 'https://cdn.example.com/hero.png',
        },
        success: true,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          downloadUrl: 'https://cdn.example.com/download/hero-side',
          fileUrl: 'https://cdn.example.com/hero-side.png',
        },
        success: true,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          downloadUrl: 'https://cdn.example.com/download/motion',
          fileUrl: 'https://cdn.example.com/motion.mp4',
        },
        success: true,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: { taskId: 'kling_task_1' },
        msg: 'success',
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedKlingTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '16:9',
      duration: 5,
      mode: 'pro',
      prompt: 'A cinematic subject enters the frame.',
      provider: 'kling-3.0',
      referenceMedia: [
        {
          fileName: 'hero.png',
          label: 'Hero',
          mediaType: 'image',
          mimeType: 'image/png',
          source: 'data:image/png;base64,AAAA',
        },
        {
          fileName: 'hero-side.png',
          label: 'Hero Side',
          mediaType: 'image',
          mimeType: 'image/png',
          source: 'data:image/png;base64,BBBB',
        },
        {
          fileName: 'motion.mp4',
          label: 'Motion',
          mediaType: 'video',
          mimeType: 'video/mp4',
          source: 'data:video/mp4;base64,AAAA',
        },
      ],
      sound: false,
    })).resolves.toEqual({ taskId: 'kling_task_1' });

    const firstUploadBody = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    const secondUploadBody = fetchMock.mock.calls[1]?.[1]?.body as FormData;
    const thirdUploadBody = fetchMock.mock.calls[2]?.[1]?.body as FormData;
    expect(firstUploadBody.get('uploadPath')).toBe('images');
    expect(secondUploadBody.get('uploadPath')).toBe('images');
    expect(thirdUploadBody.get('uploadPath')).toBe('videos');

    const createBody = JSON.parse(fetchMock.mock.calls[3]?.[1]?.body as string);
    expect(createBody).toMatchObject({
      input: {
        aspect_ratio: '16:9',
        duration: '5',
        kling_elements: [
          {
            description: 'Hero, Hero Side',
            element_input_urls: [
              'https://cdn.example.com/hero.png',
              'https://cdn.example.com/hero-side.png',
            ],
            name: 'ref_1',
          },
          {
            description: 'Motion',
            element_input_urls: ['https://cdn.example.com/motion.mp4'],
            name: 'ref_2',
          },
        ],
        mode: 'pro',
        prompt: 'A cinematic subject enters the frame. @ref_1 @ref_2',
        sound: false,
      },
      model: 'kling-3.0/video',
    });
    expect(createBody.input.multi_shots).toBe(false);
  });

  it('charges hosted Suno music generation through MasterSelects Cloud credits', () => {
    expect(calculateHostedSunoCost()).toBe(72);
    expect(getFlashBoardPriceEstimate({
      outputType: 'audio',
      providerId: 'suno-music',
      service: 'cloud',
    })?.compactLabel).toBe('72 cr');
  });

  it('charges hosted Suno Sounds generation through the same Cloud Kie.ai route family', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: { taskId: 'sounds_task_1' },
        msg: 'success',
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedSunoSoundsTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      model: 'V5',
      prompt: 'Clean sci-fi door servo, short pneumatic release.',
      soundLoop: true,
    })).resolves.toEqual({ taskId: 'market:sounds_task_1' });

    // Kie moved Suno to Market tasks; the retired V5 becomes V6.
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.kie.ai/api/v1/jobs/createTask');
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      input: {
        grab_lyrics: false,
        model: 'V6',
        prompt: 'Clean sci-fi door servo, short pneumatic release.',
        sound_loop: true,
      },
      model: 'ai-music-api/sounds',
    });
    // Kie: 2.5 credits per Sounds request, 12 per music request.
    expect(calculateHostedSunoCost('sounds')).toBe(15);
    expect(getFlashBoardPriceEstimate({
      outputType: 'audio',
      providerId: 'suno-sounds',
      service: 'cloud',
    })?.compactLabel).toBe('15 cr');
  });

  it('charges hosted Seedance 2.0 at the 6x MasterSelects cloud multiplier', () => {
    expect(calculateHostedSeedanceCost('bytedance/seedance-2', '480p', 10)).toBe(1140);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2', '720p', 10)).toBe(2460);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2', '1080p', 10)).toBe(6120);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2', '4k', 10)).toBe(12480);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-fast', '480p', 10)).toBe(702);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-fast', '720p', 10)).toBe(1488);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-mini', '720p', 10)).toBe(492);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-5-flash', '720p', 10)).toBe(2460);
    // No Kie price for Fast at 1080p: the resolution falls back to 720p instead of guessing.
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-fast', '1080p', 10)).toBe(1488);

    expect(getFlashBoardPriceEstimate({
      duration: 10,
      mode: '720p',
      outputType: 'video',
      providerId: 'bytedance/seedance-2-fast',
      service: 'cloud',
    })?.compactLabel).toBe('1488 cr');
  });

  it('charges hosted Seedance 2.5 by output plus reference-video duration', () => {
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-5', '480p', 10)).toBe(1680);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-5', '720p', 10)).toBe(3780);
    expect(calculateHostedSeedanceCost('bytedance/seedance-2-5', '720p', 10, true, 8)).toBe(4104);

    expect(getFlashBoardPriceEstimate({
      duration: 10,
      hasVideoInput: true,
      mode: '720p',
      outputType: 'video',
      providerId: 'bytedance/seedance-2-5',
      service: 'cloud',
      videoInputDuration: 8,
    })?.compactLabel).toBe('4104 cr');
  });

  it('sends hosted Seedance start and end images as exact frame fields', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: { taskId: 'seedance_task_1' },
        msg: 'success',
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedSeedanceTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '16:9',
      duration: 8,
      mode: '720p',
      prompt: 'A subject moves smoothly between the supplied frames.',
      provider: 'bytedance/seedance-2',
      startImageUrl: 'https://cdn.example.com/start.png',
      endImageUrl: 'https://cdn.example.com/end.png',
      sound: true,
    })).resolves.toEqual({ taskId: 'seedance_task_1' });

    const createBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(createBody).toMatchObject({
      input: {
        aspect_ratio: '16:9',
        duration: 8,
        first_frame_url: 'https://cdn.example.com/start.png',
        generate_audio: true,
        last_frame_url: 'https://cdn.example.com/end.png',
        resolution: '720p',
      },
      model: 'bytedance/seedance-2',
    });
    // Only the Seedance 2.5 family knows these options.
    expect(createBody.input).not.toHaveProperty('return_last_frame');
    expect(createBody.input).not.toHaveProperty('web_search');
    expect(createBody.input).not.toHaveProperty('reference_image_urls');
    expect(createBody.input).not.toHaveProperty('reference_video_urls');
    expect(createBody.input).not.toHaveProperty('reference_audio_urls');
  });

  it('rejects hosted Seedance multimodal references before making provider calls', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedSeedanceTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '16:9',
      duration: 8,
      mode: '720p',
      prompt: 'A presenter speaks naturally on camera.',
      provider: 'bytedance/seedance-2',
      referenceMedia: [{
        fileName: 'voice-drive.wav',
        mediaType: 'audio',
        mimeType: 'audio/wav',
        source: 'data:audio/wav;base64,UklGRg==',
      }],
      sound: true,
    })).rejects.toThrow('Seedance 2.0 multimodal references are temporarily disabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends every Seedance 2.5 multimodal option through the Kie task contract', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      code: 200,
      data: { taskId: 'seedance_25_task_1' },
      msg: 'success',
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedSeedanceTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: 'adaptive',
      duration: 30,
      mode: '720p',
      outputFormat: 'mov',
      prompt: 'Reference @Image1, @Video1, and @Audio1 for a coherent scene.',
      provider: 'bytedance/seedance-2-5',
      referenceMedia: [
        {
          mediaType: 'image',
          source: 'https://cdn.example.com/reference.png',
        },
        {
          duration: 12,
          mediaType: 'video',
          source: 'https://cdn.example.com/reference.mp4',
        },
        {
          duration: 8,
          mediaType: 'audio',
          source: 'https://cdn.example.com/reference.mp3',
        },
      ],
      returnLastFrame: true,
      sound: true,
      webSearch: true,
    })).resolves.toEqual({ taskId: 'seedance_25_task_1' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      input: {
        aspect_ratio: 'adaptive',
        duration: 30,
        generate_audio: true,
        nsfw_checker: true,
        output_format: 'mov',
        prompt: 'Reference @Image1, @Video1, and @Audio1 for a coherent scene.',
        reference_audio_urls: ['https://cdn.example.com/reference.mp3'],
        reference_image_urls: ['https://cdn.example.com/reference.png'],
        reference_video_urls: ['https://cdn.example.com/reference.mp4'],
        resolution: '720p',
        return_last_frame: true,
        web_search: true,
      },
      model: 'bytedance/seedance-2-5',
    });
  });

  it('forces adaptive aspect ratio for Seedance 2.5 exact-frame tasks', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      code: 200,
      data: { taskId: 'seedance_25_exact_frame_task' },
      msg: 'success',
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedSeedanceTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '16:9',
      duration: 8,
      mode: '720p',
      prompt: 'The subject turns toward the camera.',
      provider: 'bytedance/seedance-2-5',
      startImageUrl: 'https://cdn.example.com/start.png',
    })).resolves.toEqual({ taskId: 'seedance_25_exact_frame_task' });

    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      input: {
        aspect_ratio: 'adaptive',
        first_frame_url: 'https://cdn.example.com/start.png',
      },
      model: 'bytedance/seedance-2-5',
    });
  });

  it('routes hosted Flux Kontext image generation through Kie.ai special endpoints', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: {
          downloadUrl: 'https://cdn.example.com/download/source',
          fileUrl: 'https://cdn.example.com/source.png',
        },
        success: true,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: { taskId: 'flux_task_1' },
        msg: 'success',
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedImageTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '1:1',
      imageInputs: ['data:image/png;base64,AAAA'],
      prompt: 'Replace the product color with brushed steel.',
      provider: 'flux-kontext-pro',
      resolution: '1K',
    })).resolves.toEqual({ taskId: 'flux_task_1' });

    // Kie moved Flux Kontext to Market tasks (model flux1-kontext, docs 2026-12-11).
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://api.kie.ai/api/v1/jobs/createTask');
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toMatchObject({
      input: {
        aspect_ratio: '1:1',
        input_image: 'https://cdn.example.com/source.png',
        model: 'flux-kontext-pro',
        prompt: 'Replace the product color with brushed steel.',
      },
      model: 'flux1-kontext',
    });
  });

  it('refuses retired Runway jobs before calling Kie.ai', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(createHostedKlingTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, {
      aspectRatio: '16:9',
      duration: 10,
      mode: '1080p',
      prompt: 'A controlled cinematic product dolly shot.',
      provider: 'runway-video',
      sound: false,
    })).rejects.toThrow(RUNWAY_RETIRED_MESSAGE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('normalizes hosted Kie market task states and progress from recordInfo', async () => {
    const createTime = Date.UTC(2026, 4, 28, 12, 0, 0);
    const completeTime = Date.UTC(2026, 4, 28, 12, 6, 0);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: {
          createTime,
          progress: 35,
          state: 'generating',
          taskId: 'task_generating',
        },
        msg: 'success',
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        code: 200,
        data: {
          completeTime,
          failCode: '501',
          failMsg: 'Provider generation failed',
          state: 'fail ',
          taskId: 'task_failed',
        },
        msg: 'success',
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getHostedKlingTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, 'task_generating')).resolves.toMatchObject({
      createdAt: new Date(createTime).toISOString(),
      id: 'task_generating',
      progress: 0.35,
      status: 'processing',
    });

    await expect(getHostedKlingTask({
      KIEAI_API_KEY: 'kie_test_key',
    } as Partial<Env> as Env, 'task_failed')).resolves.toMatchObject({
      completedAt: new Date(completeTime).toISOString(),
      error: 'Provider generation failed',
      id: 'task_failed',
      status: 'failed',
    });
  });

  it('prices compact hosted chat models explicitly instead of falling through unknown-model defaults', () => {
    expect(getModelCreditCost('gpt-5.4-nano')).toBe(1);
    expect(getModelCreditCost('gpt-5.4-mini')).toBe(1);
    expect(getModelCreditCost('gpt-5.4')).toBe(5);
    expect(getModelCreditCost('gpt-5.5')).toBe(5);
  });

  it('labels hosted Kling prices exclusively in MasterSelects credits', () => {
    expect(getFlashBoardPriceEstimate({
      duration: 10,
      outputType: 'video',
      providerId: 'cloud-kling',
      service: 'cloud',
    })?.compactLabel).toBe('906 cr');

    expect(getFlashBoardPriceEstimate({
      duration: 10,
      outputType: 'video',
      providerId: 'cloud-kling',
      service: 'cloud',
    })?.fullLabel).toBe('906 credits');
  });
});
